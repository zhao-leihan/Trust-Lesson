// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import "./interfaces/ICredentialIssuer.sol";
import "./interfaces/IMentorStaking.sol";
import "./interfaces/IEscrowRouter.sol";

/**
 * @title EscrowRouter
 * @author Trust Lesson
 * @notice Handles P2P mentorship payments on Arbitrum via USDC escrow.
 * @dev State machine: CREATED → FUNDED → IN_SESSION → COMPLETED
 *                              ↘ DISPUTED → RESOLVED
 *
 * V2 Changes:
 * - Uses ICredentialIssuer interface (swappable: ReputationRegistry → VerifiableCredential)
 * - Uses IMentorStaking interface (swappable staking module)
 * - Supports DisputeCouncil as resolution caller (replaces single arbiter)
 * - Implements IEscrowRouter interface for DisputeCouncil callback
 */
contract EscrowRouter is ReentrancyGuard, Ownable, EIP712, IEscrowRouter {
    using SafeERC20 for IERC20;
    // ─── Constants ───────────────────────────────────────────────────
    uint256 public constant PLATFORM_FEE_BPS = 1000; // 10%
    uint256 public constant DISPUTE_TIMEOUT  = 48 hours;
    uint256 public constant BPS_DENOMINATOR  = 10_000;

    bytes32 public constant RELEASE_ESCROW_TYPEHASH = keccak256(
        "ReleaseEscrow(uint256 sessionId,address learner,uint256 nonce,uint256 deadline)"
    );
    bytes32 public constant CONFIRM_MILESTONE_TYPEHASH = keccak256(
        "ConfirmMilestone(uint256 sessionId,uint256 milestoneIndex,address learner,uint256 nonce,uint256 deadline)"
    );

    // ─── Token ───────────────────────────────────────────────────────
    IERC20 public immutable usdc;

    // ─── State Machine (Status inherited from IEscrowRouter) ────────

    struct Milestone {
        uint256 amount;   // in USDC (6 decimals)
        bool released;    // true after learner confirms
    }

    struct Session {
        address learner;
        address mentor;
        uint256 totalAmount;        // gross amount deposited by learner
        uint256 platformFeeAmount;  // deducted upfront
        Status status;
        uint256 createdAt;
        uint256 disputeDeadline;    // set when IN_SESSION starts
        Milestone[] milestones;
        string skillTag;            // skill for credential issuance
    }

    // ─── Storage ─────────────────────────────────────────────────────
    uint256 public nextSessionId;
    mapping(uint256 => Session) public sessions;
    mapping(address => uint256) public nonces;

    // Phase 1: single arbiter (kept for backward compat)
    address public arbiter;
    // Phase 1.5: DisputeCouncil multi-sig (preferred resolver)
    address public disputeCouncil;

    uint256 public accumulatedFees;

    // Modular interfaces (swappable without redeploying EscrowRouter)
    ICredentialIssuer public credentialIssuer;
    IMentorStaking    public mentorStakingModule;

    // ─── Events ──────────────────────────────────────────────────────
    event SessionCreated(uint256 indexed sessionId, address learner, address mentor, uint256 totalAmount);
    event SessionFunded(uint256 indexed sessionId, uint256 amount);
    event SessionStarted(uint256 indexed sessionId);
    event MilestoneReleased(uint256 indexed sessionId, uint256 index, uint256 amount);
    event SessionCompleted(uint256 indexed sessionId);
    event DisputeRaised(uint256 indexed sessionId, address raisedBy, bytes32 evidenceHash);
    event DisputeResolved(uint256 indexed sessionId, uint8 releasePercent);
    event SessionCancelled(uint256 indexed sessionId);
    event FeeWithdrawn(address indexed to, uint256 amount);
    event ArbiterSet(address indexed arbiter);
    event CredentialIssuerSet(address indexed issuer);
    event MentorStakingModuleSet(address indexed staking);
    event DisputeCouncilSet(address indexed council);

    // ─── Errors ──────────────────────────────────────────────────────
    error InvalidStatus(uint256 sessionId, Status current, Status required);
    error Unauthorized();
    error InvalidMilestones();
    error TransferFailed();
    error DisputeTimeoutNotReached();
    error DisputeWindowClosed();
    error InvalidReleasePercent();
    error CannotMentorSelf();
    error ZeroAddress();
    error SignatureExpired();
    error InvalidSignature();

    // ─── Constructor ─────────────────────────────────────────────────
    constructor(address _usdc, address _arbiter) Ownable(msg.sender) EIP712("TrustLessonEscrow", "1") {
        if (_usdc == address(0) || _arbiter == address(0)) revert ZeroAddress();
        usdc = IERC20(_usdc);
        arbiter = _arbiter;
    }

    // ─── Modifiers ───────────────────────────────────────────────────
    modifier onlyLearner(uint256 sessionId) {
        if (sessions[sessionId].learner != msg.sender) revert Unauthorized();
        _;
    }

    modifier onlyMentor(uint256 sessionId) {
        if (sessions[sessionId].mentor != msg.sender) revert Unauthorized();
        _;
    }

    /**
     * @dev Callable by: arbiter (Phase 1) OR disputeCouncil (Phase 1.5) OR owner.
     */
    modifier onlyResolver() {
        if (
            msg.sender != arbiter &&
            msg.sender != disputeCouncil &&
            msg.sender != owner()
        ) revert Unauthorized();
        _;
    }

    modifier inStatus(uint256 sessionId, Status required) {
        if (sessions[sessionId].status != required)
            revert InvalidStatus(sessionId, sessions[sessionId].status, required);
        _;
    }

    // ═══════════════════════════════════════════════════════════════
    // CORE SESSION FUNCTIONS
    // ═══════════════════════════════════════════════════════════════

    /**
     * @notice Learner creates a session and deposits USDC into escrow (V1 / default).
     * @param mentor The mentor's address.
     * @param milestoneAmounts Array of USDC amounts per milestone (6 decimals).
     * @return sessionId The new session ID.
     */
    function createSession(
        address mentor,
        uint256[] calldata milestoneAmounts
    ) external nonReentrant returns (uint256 sessionId) {
        return _createSession(mentor, milestoneAmounts, "");
    }

    /**
     * @notice Learner creates a session with a skillTag for V2 Verifiable Credential issuance.
     * @param mentor The mentor's address.
     * @param milestoneAmounts Array of USDC amounts per milestone (6 decimals).
     * @param skillTag Skill being learned.
     * @return sessionId The new session ID.
     */
    function createSessionWithSkill(
        address mentor,
        uint256[] calldata milestoneAmounts,
        string calldata skillTag
    ) external nonReentrant returns (uint256 sessionId) {
        return _createSession(mentor, milestoneAmounts, skillTag);
    }

    function _createSession(
        address mentor,
        uint256[] calldata milestoneAmounts,
        string memory skillTag
    ) internal returns (uint256 sessionId) {
        if (mentor == msg.sender) revert CannotMentorSelf();
        if (milestoneAmounts.length == 0 || milestoneAmounts.length > 10)
            revert InvalidMilestones();

        uint256 subtotal = 0;
        for (uint256 i = 0; i < milestoneAmounts.length; i++) {
            subtotal += milestoneAmounts[i];
        }
        uint256 fee   = (subtotal * PLATFORM_FEE_BPS) / BPS_DENOMINATOR;
        uint256 total = subtotal + fee;

        sessionId = nextSessionId++;
        Session storage s = sessions[sessionId];
        s.learner            = msg.sender;
        s.mentor             = mentor;
        s.totalAmount        = total;
        s.platformFeeAmount  = fee;
        s.status             = Status.FUNDED;
        s.createdAt          = block.timestamp;
        s.skillTag           = skillTag;

        for (uint256 i = 0; i < milestoneAmounts.length; i++) {
            s.milestones.push(Milestone({ amount: milestoneAmounts[i], released: false }));
        }

        accumulatedFees += fee;

        usdc.safeTransferFrom(msg.sender, address(this), total);

        emit SessionCreated(sessionId, msg.sender, mentor, total);
        emit SessionFunded(sessionId, total);
    }

    /**
     * @notice Mentor starts the session (moves to IN_SESSION).
     */
    function startSession(uint256 sessionId)
        external
        onlyMentor(sessionId)
        inStatus(sessionId, Status.FUNDED)
    {
        Session storage s = sessions[sessionId];
        s.status          = Status.IN_SESSION;
        s.disputeDeadline = block.timestamp + DISPUTE_TIMEOUT;
        emit SessionStarted(sessionId);
    }

    /**
     * @notice Confirms a milestone, releasing payment to mentor.
     * Only learner has the authority to release normal milestones.
     * If session is FUNDED, auto-starts session to IN_SESSION.
     */
    function confirmMilestone(uint256 sessionId, uint256 milestoneIndex)
        external
        onlyLearner(sessionId)
        nonReentrant
    {
        _confirmMilestone(sessionId, milestoneIndex);
    }

    /**
     * @notice Gasless EIP-712 meta-transaction: relayer executes confirmMilestone using learner's signature.
     */
    function confirmMilestoneWithSig(
        uint256 sessionId,
        uint256 milestoneIndex,
        uint256 deadline,
        bytes calldata signature
    ) external nonReentrant {
        if (block.timestamp > deadline) revert SignatureExpired();
        Session storage s = sessions[sessionId];
        uint256 currentNonce = nonces[s.learner];
        bytes32 structHash = keccak256(
            abi.encode(CONFIRM_MILESTONE_TYPEHASH, sessionId, milestoneIndex, s.learner, currentNonce, deadline)
        );
        address signer = ECDSA.recover(_hashTypedDataV4(structHash), signature);
        if (signer == address(0) || signer != s.learner) revert InvalidSignature();
        nonces[s.learner] = currentNonce + 1;

        _confirmMilestone(sessionId, milestoneIndex);
    }

    function _confirmMilestone(uint256 sessionId, uint256 milestoneIndex) internal {
        Session storage s = sessions[sessionId];

        if (s.status == Status.FUNDED) {
            s.status = Status.IN_SESSION;
            s.disputeDeadline = block.timestamp + DISPUTE_TIMEOUT;
            emit SessionStarted(sessionId);
        }

        if (s.status != Status.IN_SESSION)
            revert InvalidStatus(sessionId, s.status, Status.IN_SESSION);

        require(milestoneIndex < s.milestones.length, "Invalid milestone");
        require(!s.milestones[milestoneIndex].released, "Already released");

        s.milestones[milestoneIndex].released = true;
        uint256 amount = s.milestones[milestoneIndex].amount;

        usdc.safeTransfer(s.mentor, amount);

        emit MilestoneReleased(sessionId, milestoneIndex, amount);

        // Check if all milestones released → complete session
        bool allDone = true;
        for (uint256 i = 0; i < s.milestones.length; i++) {
            if (!s.milestones[i].released) { allDone = false; break; }
        }

        if (allDone) {
            s.status = Status.COMPLETED;
            emit SessionCompleted(sessionId);

            // Issue credentials via swappable ICredentialIssuer
            if (address(credentialIssuer) != address(0)) {
                try credentialIssuer.issueCompositeCredential(
                    s.mentor, s.learner, sessionId, 5, s.skillTag
                ) {} catch {}
            }
        }
    }

    /**
     * @notice Release all remaining milestones in escrow to mentor in a single transaction.
     * Only learner has the authority to release normal escrow.
     */
    function releaseEscrow(uint256 sessionId)
        external
        onlyLearner(sessionId)
        nonReentrant
    {
        _releaseEscrow(sessionId);
    }

    /**
     * @notice Gasless EIP-712 meta-transaction: relayer executes releaseEscrow using learner's signature.
     * Learner signs once off-chain (zero gas), platform sponsor submits tx on-chain.
     */
    function releaseEscrowWithSig(
        uint256 sessionId,
        uint256 deadline,
        bytes calldata signature
    ) external nonReentrant {
        if (block.timestamp > deadline) revert SignatureExpired();
        Session storage s = sessions[sessionId];
        uint256 currentNonce = nonces[s.learner];
        bytes32 structHash = keccak256(
            abi.encode(RELEASE_ESCROW_TYPEHASH, sessionId, s.learner, currentNonce, deadline)
        );
        address signer = ECDSA.recover(_hashTypedDataV4(structHash), signature);
        if (signer == address(0) || signer != s.learner) revert InvalidSignature();
        nonces[s.learner] = currentNonce + 1;

        _releaseEscrow(sessionId);
    }

    function _releaseEscrow(uint256 sessionId) internal {
        Session storage s = sessions[sessionId];

        if (s.status == Status.FUNDED) {
            s.status = Status.IN_SESSION;
            s.disputeDeadline = block.timestamp + DISPUTE_TIMEOUT;
            emit SessionStarted(sessionId);
        }

        if (s.status != Status.IN_SESSION)
            revert InvalidStatus(sessionId, s.status, Status.IN_SESSION);

        uint256 unpaid = 0;
        for (uint256 i = 0; i < s.milestones.length; i++) {
            if (!s.milestones[i].released) {
                s.milestones[i].released = true;
                unpaid += s.milestones[i].amount;
                emit MilestoneReleased(sessionId, i, s.milestones[i].amount);
            }
        }

        s.status = Status.COMPLETED;
        emit SessionCompleted(sessionId);

        if (unpaid > 0) {
            usdc.safeTransfer(s.mentor, unpaid);
        }

        if (address(credentialIssuer) != address(0)) {
            try credentialIssuer.issueCompositeCredential(
                s.mentor, s.learner, sessionId, 5, s.skillTag
            ) {} catch {}
        }
    }

    /**
     * @notice Mentor claims all unreleased milestones after disputeDeadline expires without dispute.
     * Protects mentor against learner abandonment/ghosting.
     */
    function claimTimeout(uint256 sessionId)
        external
        onlyMentor(sessionId)
        inStatus(sessionId, Status.IN_SESSION)
        nonReentrant
    {
        Session storage s = sessions[sessionId];
        if (block.timestamp <= s.disputeDeadline) revert DisputeTimeoutNotReached();

        uint256 unpaid = 0;
        for (uint256 i = 0; i < s.milestones.length; i++) {
            if (!s.milestones[i].released) {
                s.milestones[i].released = true;
                unpaid += s.milestones[i].amount;
                emit MilestoneReleased(sessionId, i, s.milestones[i].amount);
            }
        }

        s.status = Status.COMPLETED;
        emit SessionCompleted(sessionId);

        if (unpaid > 0) {
            usdc.safeTransfer(s.mentor, unpaid);
        }

        if (address(credentialIssuer) != address(0)) {
            try credentialIssuer.issueCompositeCredential(
                s.mentor, s.learner, sessionId, 5, s.skillTag
            ) {} catch {}
        }
    }

    /**
     * @notice Learner or mentor raises a dispute.
     * Opens a case in the DisputeCouncil if configured.
     */
    function raiseDispute(uint256 sessionId, bytes32 evidenceHash)
        external
        inStatus(sessionId, Status.IN_SESSION)
    {
        Session storage s = sessions[sessionId];
        if (block.timestamp > s.disputeDeadline) revert DisputeWindowClosed();
        require(
            msg.sender == s.learner || msg.sender == s.mentor,
            "Not a party"
        );

        s.status = Status.DISPUTED;
        emit DisputeRaised(sessionId, msg.sender, evidenceHash);
    }

    /**
     * @notice Resolve a dispute.
     * Callable by: arbiter, disputeCouncil, or owner.
     * In Phase 1.5: DisputeCouncil calls this after 3-of-5 quorum.
     * @param releasePercent 0-100: % of unreleased amount to release to mentor.
     */
    function resolveDispute(uint256 sessionId, uint8 releasePercent)
        external
        override
        onlyResolver
        inStatus(sessionId, Status.DISPUTED)
        nonReentrant
    {
        if (releasePercent > 100) revert InvalidReleasePercent();

        Session storage s = sessions[sessionId];
        s.status = Status.RESOLVED;

        // Calculate unreleased funds across milestones to prevent double-spending
        uint256 unreleasedAmount = 0;
        for (uint256 i = 0; i < s.milestones.length; i++) {
            if (!s.milestones[i].released) {
                unreleasedAmount += s.milestones[i].amount;
                s.milestones[i].released = true;
            }
        }

        uint256 toMentor  = (unreleasedAmount * releasePercent) / 100;
        uint256 toLearner = unreleasedAmount - toMentor;

        if (toMentor > 0) {
            usdc.safeTransfer(s.mentor, toMentor);
        }
        if (toLearner > 0) {
            usdc.safeTransfer(s.learner, toLearner);
        }

        emit DisputeResolved(sessionId, releasePercent);
    }

    /**
     * @notice Cancel a session that is still in FUNDED state (not started).
     * Only learner can cancel; 100% full refund to learner and fee reversed.
     */
    function cancelSession(uint256 sessionId)
        external
        onlyLearner(sessionId)
        inStatus(sessionId, Status.FUNDED)
        nonReentrant
    {
        Session storage s = sessions[sessionId];
        s.status = Status.CANCELLED;

        // Full refund: 100% of totalAmount returned to learner
        uint256 total = s.totalAmount;
        accumulatedFees -= s.platformFeeAmount; // reverse fee accumulation on cancel
        usdc.safeTransfer(s.learner, total);

        emit SessionCancelled(sessionId);
    }

    // ═══════════════════════════════════════════════════════════════
    // IEscrowRouter INTERFACE IMPLEMENTATION
    // ═══════════════════════════════════════════════════════════════

    function getSessionStatus(uint256 sessionId)
        external
        view
        override
        returns (IEscrowRouter.Status)
    {
        return IEscrowRouter.Status(uint8(sessions[sessionId].status));
    }

    function getSessionParties(uint256 sessionId)
        external
        view
        override
        returns (address learner, address mentor)
    {
        learner = sessions[sessionId].learner;
        mentor  = sessions[sessionId].mentor;
    }

    // ═══════════════════════════════════════════════════════════════
    // ADMIN
    // ═══════════════════════════════════════════════════════════════

    function withdrawFees(address to) external onlyOwner nonReentrant {
        uint256 amount = accumulatedFees;
        accumulatedFees = 0;
        usdc.safeTransfer(to, amount);
        emit FeeWithdrawn(to, amount);
    }

    function setArbiter(address _arbiter) external onlyOwner {
        if (_arbiter == address(0)) revert ZeroAddress();
        arbiter = _arbiter;
        emit ArbiterSet(_arbiter);
    }

    function setDisputeCouncil(address _council) external onlyOwner {
        if (_council == address(0)) revert ZeroAddress();
        disputeCouncil = _council;
        emit DisputeCouncilSet(_council);
    }

    function setCredentialIssuer(address _issuer) external onlyOwner {
        if (_issuer == address(0)) revert ZeroAddress();
        credentialIssuer = ICredentialIssuer(_issuer);
        emit CredentialIssuerSet(_issuer);
    }

    function setMentorStakingModule(address _staking) external onlyOwner {
        if (_staking == address(0)) revert ZeroAddress();
        mentorStakingModule = IMentorStaking(_staking);
        emit MentorStakingModuleSet(_staking);
    }

    // ═══════════════════════════════════════════════════════════════
    // VIEW
    // ═══════════════════════════════════════════════════════════════

    function getSession(uint256 sessionId) external view returns (
        address learner,
        address mentor,
        uint256 totalAmount,
        uint256 platformFeeAmount,
        Status status,
        uint256 createdAt,
        uint256 milestoneCount
    ) {
        Session storage s = sessions[sessionId];
        return (
            s.learner,
            s.mentor,
            s.totalAmount,
            s.platformFeeAmount,
            s.status,
            s.createdAt,
            s.milestones.length
        );
    }

    function getMilestone(uint256 sessionId, uint256 index)
        external
        view
        returns (uint256 amount, bool released)
    {
        Milestone storage m = sessions[sessionId].milestones[index];
        return (m.amount, m.released);
    }
}
