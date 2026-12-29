import type {
  ContentCategory,
  ContentIntensity,
  DoodlLanguage,
  DoodlWordCategory,
  GameId,
  ReactionEmoji,
} from '../constants/games';
import type { ImposterCategoryId, ImposterWordDifficulty } from '../constants/imposterWords';

export type RoomVisibility = 'public' | 'private' | 'invite-only';

export type PlayerPresence = 'online' | 'disconnected' | 'reconnecting' | 'playing' | 'waiting';

export interface PlayerInfo {
  id: string;
  sessionId: string;
  userId?: string | null;
  nickname: string;
  avatarId: string;
  isHost: boolean;
  isReady: boolean;
  isGuest: boolean;
  isBot?: boolean;
  presence: PlayerPresence;
  score: number;
  joinedAt: number;
}

export interface RoomSettings {
  visibility: RoomVisibility;
  maxPlayers: number;
  hasPassword: boolean;
  isLocked: boolean;
  allowGuestJoin: boolean;
  allowPlayerSubmissions: boolean;
  requireHostApproval: boolean;
  allowAnonymousSubmissions: boolean;
  allowSkip: boolean;
  maxSkips: number;
  enableScoring: boolean;
  enableChat: boolean;
  intensity: ContentIntensity;
  categories: ContentCategory[];
  rounds: number;
  timerSeconds: number;
  anonymousMessagesPerPlayer: number;
  anonymousMode: 'classic' | 'spotlight';
  revealAuthorsInAnonymous: boolean;
  noConsecutiveKing: boolean;
  imposterSettings?: ImposterSettings;
  doodlSettings?: DoodlSettings;
  unoSettings?: UnoSettings;
  memorySettings?: { gridSize: '4x4' | '4x6' | '6x6'; themeId?: string };
  chessTimeControlSec?: number; // 0 = no clock, 60 | 180 | 300
}

export interface ChatMessage {
  id: string;
  roomId: string;
  senderId: string | null;
  senderName: string;
  senderAvatar: string;
  content: string;
  type: 'user' | 'system';
  timestamp: number;
}

export interface ReactionPayload {
  id: string;
  playerId: string;
  playerName: string;
  emoji: ReactionEmoji;
  timestamp: number;
}

export interface RoomState {
  id: string;
  code: string;
  name: string;
  hostId: string;
  selectedGame: GameId;
  status: 'lobby' | 'playing' | 'results';
  settings: RoomSettings;
  players: PlayerInfo[];
  createdAt: number;
}

// ============================================================================
// Game-Specific Public & Private State Types
// ============================================================================

export type TruthDarePhase =
  | 'selecting-player'
  | 'choosing-type'
  | 'performing'
  | 'round-summary'
  | 'finished';

export interface TruthDarePromptItem {
  id: string;
  type: 'truth' | 'dare';
  text: string;
  category: ContentCategory;
  intensity: ContentIntensity;
  source: 'builtin' | 'player' | 'host';
  approved: boolean;
}

export interface TruthDareState {
  gameId: 'truth-dare';
  phase: TruthDarePhase;
  round: number;
  totalRounds: number;
  activePlayerId: string | null;
  choice: 'truth' | 'dare' | null;
  currentPrompt: TruthDarePromptItem | null;
  lastOutcome: {
    playerId: string;
    playerName: string;
    choice: 'truth' | 'dare';
    outcome: 'completed' | 'skipped' | 'passed';
    pointsAwarded: number;
  } | null;
  skipsUsed: Record<string, number>;
  pendingSubmissionsCount: number;
  /** Only populated for host when moderation is enabled */
  pendingSubmissions?: TruthDarePromptItem[];
  endsAt: number | null;
}

export type KingsGamePhase =
  | 'coup-dares'
  | 'shuffling'
  | 'king-announced'
  | 'king-assigning'
  | 'revealing'
  | 'king-twist'
  | 'finished';

export type KingsMissionLevel = 'chill' | 'funny' | 'embarrassing' | 'savage';

export interface KingsPublicAssignment {
  index: number;
  targetNumber: number;
  unmasked: boolean;
  targetPlayerId: string | null;
  targetPlayerName: string | null;
  targetPlayerAvatar?: string | null;
  jointTargetNumber?: number | null;
  jointTargetPlayerId?: string | null;
  jointTargetPlayerName?: string | null;
  jointTargetPlayerAvatar?: string | null;
  type: 'truth' | 'dare';
  level: KingsMissionLevel;
  isStarPick?: boolean;
  text: string;
  status: 'pending' | 'completed' | 'creative' | 'skipped' | 'passed';
}

export interface KingsNumberSlot {
  number: number;
  playerId: string;
  /** Omitted for King's draftSlots so the King doesn't know who holds which number */
  playerName?: string;
}

export interface KingsTwistInfo {
  decreedByName: string;
  text: string;
  status: 'pending' | 'completed' | 'skipped';
}

export interface KingsGameState {
  gameId: 'kings-game';
  phase: KingsGamePhase;
  round: number;
  totalRounds: number;
  kingPlayerId: string | null;
  kingPlayerName: string | null;
  coupDaresSubmittedPlayerIds: string[];
  /** Shuffled player numbers (playerName hidden until unmasked during reveal) */
  numberSlots: Array<{ number: number }>;
  totalAssignmentsNeeded: number;
  assignmentsSubmitted: boolean;
  /** Revealed assignments so far (never includes unrevealed secret assignments) */
  revealedAssignments: KingsPublicAssignment[];
  currentRevealIndex: number;
  kingTwist: KingsTwistInfo | null;
  endsAt: number | null;
}

export interface KingsPrivateState {
  myNumber: number;
  isKing: boolean;
  hasSubmittedCoupDare: boolean;
  /** Only sent to the King while assigning (numbers only, no names!) */
  draftSlots?: Array<{ number: number }>;
}

export type WhoSaidThatPhase =
  | 'selecting-spotlight'
  | 'submitting'
  | 'guessing'
  | 'reveal'
  | 'finished';

export interface AnonymousPublicStatement {
  id: string;
  text: string;
  category: ContentCategory;
  /** Only populated in 'reveal' phase if room settings allow author reveal */
  authorId?: string;
  authorName?: string;
}

export interface RoundPointAward {
  points: number;
  multiplier?: number;
  label?: string;
}

export interface WhoSaidThatState {
  gameId: 'who-said-that';
  phase: WhoSaidThatPhase;
  mode: 'classic' | 'spotlight';
  spotlightPlayerId: string | null;
  spotlightPlayerName: string | null;
  messagesPerPlayer: number;
  round: number;
  totalStatements: number;
  submissionsReceivedCount: number;
  submittedPlayerIds: string[];
  currentStatementIndex: number;
  /** NEVER contains authorId during submitting or guessing phases */
  currentStatement: AnonymousPublicStatement | null;
  guessesCount: number;
  guessedPlayerIds: string[];
  voteDistribution: Record<string, number>;
  /** Maps targetPlayerId -> array of voterPlayerIds for live voting balls */
  liveVotes: Record<string, string[]>;
  roundPoints?: Record<string, RoundPointAward>;
  mySubmissionCount: number;
  endsAt: number | null;
}

export type PartyGamePhase = 'prompt' | 'voting' | 'reveal' | 'finished';

export interface PartyOption {
  id: string;
  label: string;
}

export interface PartyGameState {
  gameId: Exclude<GameId, 'truth-dare' | 'kings-game' | 'who-said-that'>;
  phase: PartyGamePhase;
  round: number;
  totalRounds: number;
  promptText: string;
  subText?: string;
  options: PartyOption[];
  votedPlayerIds: string[];
  /** Revealed after voting closes */
  voteCounts: Record<string, number>;
  winnerOptionId?: string | null;
  /** For Two Truths & a Lie or Quiz */
  correctOptionId?: string | null;
  /** For Random Wheel: winning slice index determined by server */
  wheelWinnerIndex?: number | null;
  /** For Two Truths & a Lie: active storyteller */
  storytellerId?: string | null;
  roundPoints?: Record<string, RoundPointAward>;
  endsAt: number | null;
}

export type ImposterMode = 'classic' | 'undercover' | 'spy';
export type ImposterClueMode = 'text' | 'voice';

export type ImposterPhase =
  | 'ROLE_ASSIGNMENT'
  | 'CLUE_PHASE'
  | 'DISCUSSION_PHASE'
  | 'VOTING_PHASE'
  | 'REVOTE_PHASE'
  | 'ELIMINATION_PHASE'
  | 'FINAL_GUESS_PHASE'
  | 'RESULTS_PHASE';

export interface ImposterSettings {
  mode: ImposterMode;
  clueMode: ImposterClueMode;
  imposterCount: 'auto' | 1 | 2 | 3;
  clueRounds: 1 | 2 | 3;
  clueDurationSeconds: 20 | 30 | 45;
  discussionDurationSeconds: 30 | 60 | 90;
  votingDurationSeconds: 20 | 30 | 45;
  category: ImposterCategoryId | 'all' | 'custom';
  difficulty: ImposterWordDifficulty | 'mixed';
  anonymousVoting: boolean;
  revealEliminatedRole: boolean;
  finalImposterGuess: boolean;
  customWords: string[];
}

export interface ImposterClueEntry {
  id: string;
  round: number;
  playerId: string;
  playerName: string;
  avatarId: string;
  clue: string;
  skipped: boolean;
  submittedAt: number;
}

export interface ImposterEliminationInfo {
  playerId: string;
  nickname: string;
  avatarId: string;
  role: 'innocent' | 'imposter' | null;
  wasImposter: boolean | null;
  voteCounts: Record<string, number>;
  votersByTarget?: Record<string, string[]>;
}

export interface ImposterAward {
  title: string;
  playerId: string;
  nickname: string;
  description: string;
}

export interface ImposterState {
  gameId: 'imposter';
  mode: ImposterMode;
  clueMode: ImposterClueMode;
  phase: ImposterPhase;
  round: number;
  totalClueRounds: number;
  categoryLabel: string;
  activePlayerIds: string[];
  eliminatedPlayerIds: string[];
  confirmedPlayerIds: string[];
  turnOrder: string[];
  currentTurnIndex: number;
  currentTurnPlayerId: string | null;
  clues: ImposterClueEntry[];
  votedPlayerIds: string[];
  tiedPlayerIds: string[];
  lastElimination: ImposterEliminationInfo | null;
  finalGuessPlayerId: string | null;
  finalGuessAttempt: { guess: string; correct: boolean } | null;
  winningTeam: 'innocents' | 'imposters' | null;
  winReason: string | null;
  /** Only populated in RESULTS_PHASE */
  secretWord: string | null;
  /** Only populated in RESULTS_PHASE */
  revealedRoles: Record<string, 'innocent' | 'imposter'> | null;
  /** Only populated in RESULTS_PHASE */
  awards: ImposterAward[];
  impostersRemaining: number;
  startedAt: number;
  endsAt: number | null;
}

export interface ImposterPrivateState {
  role: 'innocent' | 'imposter';
  secretWord: string | null;
  confirmed: boolean;
  hasVoted: boolean;
  votedForId: string | null;
  isEliminated: boolean;
}

export type LudoColor = 'red' | 'green' | 'yellow' | 'blue';

export type LudoPhase = 'rolling' | 'moving' | 'finished';

export interface LudoToken {
  id: number; // 0..3
  /** -1 = yard, 0..50 = main track relative to color start, 51..55 = home stretch, 56 = finished */
  progress: number;
}

export interface LudoPlayerState {
  playerId: string;
  nickname: string;
  avatarId: string;
  color: LudoColor;
  tokens: LudoToken[];
  finishedCount: number;
  captures: number;
}

export interface LudoState {
  gameId: 'ludo';
  phase: LudoPhase;
  turnOrder: string[];
  activePlayerIndex: number;
  activePlayerId: string;
  diceValue: number | null;
  consecutiveSixes: number;
  rollCount: number;
  movableTokenIds: number[];
  players: LudoPlayerState[];
  winnerId: string | null;
  lastEvent: string | null;
}

export type DoodlPhase =
  | 'WORD_SELECTION'
  | 'DRAWING'
  | 'ROUND_END'
  | 'GAME_END';

export type DoodlTool =
  | 'pencil'
  | 'marker'
  | 'eraser'
  | 'fill'
  | 'line'
  | 'arrow'
  | 'rect'
  | 'circle'
  | 'triangle'
  | 'star'
  | 'spray';

export interface DoodlPoint {
  x: number;
  y: number;
}

export interface DoodlStroke {
  id: string;
  playerId: string;
  tool: DoodlTool;
  color: string;
  size: number;
  points: DoodlPoint[];
  filled?: boolean;
  opacity?: number;
  mirror?: boolean;
}

export interface DoodlSettings {
  language: DoodlLanguage;
  categories: DoodlWordCategory[];
  rounds: number;
  drawTime: number;
  hintsCount: number;
  customWords: string[];
  useCustomWordsOnly: boolean;
  allowCustomPlayerWord: boolean;
}

export interface DoodlState {
  gameId: 'doodl';
  phase: DoodlPhase;
  round: number;
  totalRounds: number;
  turnOrder: string[];
  currentDrawerId: string | null;
  currentDrawerName: string | null;
  wordHint: string;
  wordLength: number;
  guessedPlayerIds: string[];
  roundScores: Record<string, number>;
  revealedWord: string | null;
  roundEndReason: 'all_guessed' | 'time_up' | 'drawer_left' | null;
  endsAt: number | null;
}

export interface DoodlPrivateState {
  wordOptions: string[];
  secretWord: string | null;
}

export interface RoomInvitePayload {
  id: string;
  roomCode: string;
  roomName: string;
  gameId: GameId;
  gameName: string;
  hostName: string;
  hostAvatar: string;
  createdAt: number;
}

export type UnoColor = 'red' | 'yellow' | 'green' | 'blue';
export type UnoCardColor = UnoColor | 'wild';
export type UnoCardValue =
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | 'skip'
  | 'reverse'
  | 'draw2'
  | 'wild'
  | 'wild4';

export interface UnoCard {
  id: string;
  color: UnoCardColor;
  value: UnoCardValue;
}

export interface UnoSettings {
  stackDrawCards: boolean;
  drawMode: 'single' | 'until-playable';
  sevenZeroRule: boolean;
  turnSeconds: number;
}

export interface UnoMoveEvent {
  seq: number;
  type: 'start' | 'play' | 'draw' | 'pass' | 'uno' | 'catch' | 'swap' | 'win';
  actorId: string;
  targetId?: string;
  card?: UnoCard;
  drawCount?: number;
  chosenColor?: UnoColor;
  penaltyTotal?: number;
}

export interface UnoState {
  gameId: 'uno';
  phase: 'PLAYING' | 'GAME_END';
  turnOrder: string[];
  currentPlayerId: string | null;
  direction: 1 | -1;
  topCard: UnoCard;
  recentDiscards: UnoCard[];
  activeColor: UnoColor;
  drawPileCount: number;
  pendingDrawCount: number;
  pendingDrawType: 'draw2' | 'wild4' | null;
  hasDrawnThisTurn: boolean;
  cardCounts: Record<string, number>;
  unoCalledIds: string[];
  vulnerableUnoPlayerId: string | null;
  lastActionText: string;
  lastEvent?: UnoMoveEvent;
  winnerId: string | null;
  endsAt: number | null;
}

export interface UnoPrivateState {
  hand: UnoCard[];
  playableCardIds: string[];
  drawnPlayableCardId: string | null;
}

export interface TicTacToeState {
  gameId: 'tic-tac-toe';
  phase: 'playing' | 'round-over' | 'finished';
  board: Array<'X' | 'O' | null>; // 9 cells (0..8)
  playerXId: string;
  playerOId: string;
  currentTurnPlayerId: string;
  round: number;
  targetWins: number;
  wins: Record<string, number>;
  draws: number;
  winnerId: string | null;
  isDraw: boolean;
  winningLine: number[] | null;
  lastMoveIndex: number | null;
  queuePlayerIds: string[];
  lastActionText: string;
}

export interface DotsAndBoxesState {
  gameId: 'dots-and-boxes';
  phase: 'playing' | 'finished';
  gridSize: number; // number of boxes per side (4 => 5x5 dots, 16 boxes)
  turnOrder: string[];
  activePlayerId: string;
  playerColors: Record<string, string>;
  // owner playerId or null
  hLines: Array<string | null>; // (gridSize + 1) * gridSize
  vLines: Array<string | null>; // gridSize * (gridSize + 1)
  boxes: Array<string | null>; // gridSize * gridSize
  boxCounts: Record<string, number>;
  lastMove: { kind: 'h' | 'v'; index: number; playerId: string } | null;
  lastActionText: string;
}

export type ChessColor = 'w' | 'b';
export type ChessPieceType = 'P' | 'N' | 'B' | 'R' | 'Q' | 'K';
export type ChessPiece = `${ChessColor}${ChessPieceType}`;

export interface ChessMoveOption {
  from: number; // 0..63 (row 0 = rank 8, row 7 = rank 1)
  to: number;   // 0..63
  isCapture?: boolean;
  isPromotion?: boolean;
}

export interface ChessState {
  gameId: 'chess';
  phase: 'playing' | 'round-over' | 'finished';
  board: Array<ChessPiece | null>; // 64 squares
  whitePlayerId: string;
  blackPlayerId: string;
  turn: ChessColor;
  currentTurnPlayerId: string;
  castling: { wK: boolean; wQ: boolean; bK: boolean; bQ: boolean };
  enPassantTarget: number | null;
  halfMoveClock: number;
  fullMoveNumber: number;
  inCheckColor: ChessColor | null;
  lastMove: { from: number; to: number } | null;
  legalMoves: ChessMoveOption[];
  capturedByWhite: ChessPiece[];
  capturedByBlack: ChessPiece[];
  moveHistory: string[];
  round: number;
  wins: Record<string, number>;
  draws: number;
  winnerId: string | null;
  isDraw: boolean;
  endReason: 'checkmate' | 'stalemate' | 'resign' | 'draw' | 'insufficient' | '50-move' | 'timeout' | null;
  timeControlSec?: number;
  whiteTimeMs?: number;
  blackTimeMs?: number;
  clockUpdatedAt?: number;
  queuePlayerIds: string[];
  lastActionText: string;
}

export type RpsChoice = 'rock' | 'paper' | 'scissors';

export interface RockPaperScissorsState {
  gameId: 'rock-paper-scissors';
  phase: 'choosing' | 'reveal' | 'finished';
  player1Id: string;
  player2Id: string;
  lockedPlayerIds: string[];
  /** Populated only in 'reveal' or 'finished' so picks stay secret */
  revealedChoices: Record<string, RpsChoice> | null;
  round: number;
  targetWins: number;
  wins: Record<string, number>;
  draws: number;
  winnerId: string | null;
  isDraw: boolean;
  queuePlayerIds: string[];
  lastActionText: string;
}

export interface MemoryCardView {
  index: number;
  /** Null when face-down (anti-cheat: symbol hidden until flipped or matched) */
  symbol: string | null;
  matchedBy: string | null;
  isFlipped: boolean;
}

export interface MemoryMatchState {
  gameId: 'memory-match';
  phase: 'playing' | 'mismatch' | 'finished';
  themeId: string;
  themeName: string;
  themeAccent: string;
  themeBackIcon: string;
  gridCols: number; // 4 for 4x4/4x6, 6 for 6x6
  turnOrder: string[];
  activePlayerId: string;
  playerColors: Record<string, string>;
  cards: MemoryCardView[]; // 16 cards (4x4 = 8 pairs)
  flippedIndices: number[];
  pairCounts: Record<string, number>;
  winnerId: string | null;
  lastActionText: string;
}

export interface Connect4State {
  gameId: 'connect-4';
  phase: 'playing' | 'round-over' | 'finished';
  rows: number; // 6
  cols: number; // 7
  /** 42 cells: row * cols + col (row 0 = top, row 5 = bottom) */
  board: Array<1 | 2 | null>;
  player1Id: string;
  player2Id: string;
  currentTurnPlayerId: string;
  round: number;
  targetWins: number;
  wins: Record<string, number>;
  draws: number;
  winnerId: string | null;
  isDraw: boolean;
  winningCells: number[] | null;
  lastMoveIndex: number | null;
  queuePlayerIds: string[];
  lastActionText: string;
}

export interface HangmanState {
  gameId: 'hangman';
  phase: 'playing' | 'round-over' | 'finished';
  category: string;
  wordLength: number;
  /** Revealed letters or '_' */
  maskedWord: string[];
  guessedLetters: string[];
  wrongLetters: string[];
  maxWrong: number;
  wrongCount: number;
  revealedWord: string | null;
  turnOrder: string[];
  activePlayerId: string;
  round: number;
  wins: Record<string, number>;
  winnerId: string | null;
  isLoss: boolean;
  lastActionText: string;
}

export interface BattleshipShip {
  id: string;
  name: string;
  cells: number[];
  hits: number[];
}

export interface BattleshipState {
  gameId: 'battleship';
  phase: 'playing' | 'finished';
  size: number; // 8
  player1Id: string;
  player2Id: string;
  activePlayerId: string;
  /** Shots fired BY each player at opponent's board: cellIdx -> 'hit' | 'miss' | 'sunk' */
  shotsByPlayer: Record<string, Record<number, 'hit' | 'miss' | 'sunk'>>;
  /** Number of enemy ships still afloat for each player to sink */
  shipsRemaining: Record<string, number>;
  winnerId: string | null;
  lastShot: { shooterId: string; cell: number; result: 'hit' | 'miss' | 'sunk' } | null;
  lastActionText: string;
}

export type CheckersPiece = 'r' | 'R' | 'b' | 'B'; // r/b normal, R/B king

export interface CheckersMoveOption {
  from: number;
  to: number;
  captureIndex?: number;
}

export interface CheckersState {
  gameId: 'checkers';
  phase: 'playing' | 'round-over' | 'finished';
  board: Array<CheckersPiece | null>; // 64 squares
  redPlayerId: string;
  blackPlayerId: string;
  turn: 'r' | 'b';
  currentTurnPlayerId: string;
  legalMoves: CheckersMoveOption[];
  redCount: number;
  blackCount: number;
  round: number;
  wins: Record<string, number>;
  winnerId: string | null;
  lastMove: { from: number; to: number } | null;
  queuePlayerIds: string[];
  lastActionText: string;
}

export type ActiveGameState =
  | TruthDareState
  | KingsGameState
  | WhoSaidThatState
  | PartyGameState
  | ImposterState
  | LudoState
  | DoodlState
  | UnoState
  | TicTacToeState
  | DotsAndBoxesState
  | ChessState
  | RockPaperScissorsState
  | MemoryMatchState
  | Connect4State
  | HangmanState
  | BattleshipState
  | CheckersState;

export interface GameResultSummary {
  gameId: GameId;
  gameName: string;
  rankings: Array<{
    playerId: string;
    nickname: string;
    avatarId: string;
    score: number;
    rank: number;
    badge?: string;
  }>;
  highlights: Array<{
    title: string;
    description: string;
  }>;
  endedAt: number;
}

// ============================================================================
// Real-Time Voice Chat Types
// ============================================================================

export type VoiceConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'connection-lost'
  | 'permission-denied'
  | 'mic-unavailable';

export interface VoiceParticipant {
  playerId: string;
  nickname: string;
  avatarId: string;
  isMuted: boolean;
  isSpeaking: boolean;
  connectionState: 'connected' | 'reconnecting' | 'disconnected';
  /** True when auto-muted & voice-banned for spoiling the answer — only Host can unmute */
  isVoiceBanned?: boolean;
  voiceBanReason?: string | null;
  spoilerCount?: number;
}

export interface VoiceSpoilerAlertPayload {
  id: string;
  playerId: string;
  nickname: string;
  avatarId: string;
  gameId: GameId | null;
  penaltyPoints: number;
  spoilerCount: number;
  reason: string;
  source: 'auto' | 'host';
  timestamp: number;
}

export interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}
