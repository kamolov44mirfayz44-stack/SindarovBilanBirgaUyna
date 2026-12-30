

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
// FIX: Import `React` to make the `React.*` type annotations available.
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Chess, Square, Move } from 'chess.js';
import { Modality, FunctionDeclaration, Type, FunctionResponse, LiveConnectConfig, GoogleGenAI } from "../../genaiProxy";
import html2canvas from 'html2canvas';
import { useLiveAPIContext } from '../contexts/LiveAPIProvider';
import { useSettings } from '../contexts/SettingsContext';
import { AudioRecorder } from '../lib/audio-recorder';
import { ConversationTurn, PieceInstance, AnalysisState, StrategyInjectionStatus, StrategyDebugState } from '../types';
import { pieceTypeMap, getSquareColor } from '../lib/utils';

// Tool Definitions
const movePieceTool: FunctionDeclaration = { 
  name: 'move_piece', 
  description: 'Moves YOU (the currently active piece) to a new square. You CANNOT move other pieces. If the user wants another piece to move, you MUST use `yield_control_to_piece` instead.', 
  parameters: { type: Type.OBJECT, properties: { to: { type: Type.STRING, description: 'The algebraic notation of the destination square (e.g., "e4").' } }, required: ['to'] } 
};
const getBoardStateTool: FunctionDeclaration = { name: 'get_board_state', description: 'Gets the current state of the chessboard, including a text-based grid and whose turn it is.', parameters: { type: Type.OBJECT, properties: {} } };
const updateSelfIdentityTool: FunctionDeclaration = { name: 'update_self_identity', description: 'Call this ONLY if you are confused about your current location. Do not call this after moving.', parameters: { type: Type.OBJECT, properties: {} } };
const yieldControlTool: FunctionDeclaration = {
  name: 'yield_control_to_piece',
  description: 'Use this tool to pass the conversation to another friendly piece. CRITICAL: You must speak a very short goodbye message to the user BEFORE calling this tool. It must be the final action of your turn and then call the tool',
  parameters: {
    type: Type.OBJECT,
    properties: {
      square: { type: Type.STRING, description: 'The algebraic notation of the square where the friendly piece you want to talk to is located (e.g., "d1").' },
      handoff_message: { type: Type.STRING, description: 'A brief internal briefing for the next piece so they know why you called them (e.g., "The user wants you to move to e4", "Explain your defensive role").' }
    },
    required: ['square', 'handoff_message']
  }
};
const consultStrategyTool: FunctionDeclaration = {
    name: 'consult_strategy',
    description: 'Call this tool if the user explicitly asks for strategic advice AND you do not have a recent strategy update. Do NOT call this if you already have the strategy. Tell the user you need a moment to think, then call this.',
    parameters: { type: Type.OBJECT, properties: {} }
};

interface UseAppInteractionsProps {
    game: Chess;
    pieceInstances: Record<string, PieceInstance | null>;
    conversationHistories: Record<string, ConversationTurn[]>;
    executeMove: (move: Move, onOpponentMoved?: (finalGame: Chess) => void | Promise<void>) => void;
    setConversationHistories: React.Dispatch<React.SetStateAction<Record<string, ConversationTurn[]>>>;
    generatePieceImage: (piece: PieceInstance) => Promise<void>;
    pieceImageUrls: Record<string, string>;
    boardRef: React.RefObject<HTMLDivElement>;
    setDebugSystemPrompt: (prompt: string | null) => void;
    // FIX: Update the type for `setDebugLatestTurnContext` to allow for functional updates, resolving an assignment error.
    setDebugLatestTurnContext: React.Dispatch<React.SetStateAction<string | null>>;
    setDebugStrategy: React.Dispatch<React.SetStateAction<StrategyDebugState>>;
    setDebugLastImage: (image: string | null) => void;
}

const piecePluralMap: Record<string, string> = {
    k: 'Shohlar',
    q: 'Farzinlar',
    r: 'Ruhlar',
    b: 'Fillar',
    n: 'Otlar',
    p: 'Piyodalar',
};

const formatPieceList = (pieces: PieceInstance[]) => {
    const groupedPieces = pieces.reduce((acc, piece) => {
        if (!acc[piece.type]) {
            acc[piece.type] = [];
        }
        acc[piece.type].push(piece);
        return acc;
    }, {} as Record<string, PieceInstance[]>);

    const pieceOrder: (keyof typeof pieceTypeMap)[] = ['k', 'q', 'r', 'b', 'n', 'p'];
    
    return pieceOrder
        .filter(type => groupedPieces[type])
        .map(type => {
            const pluralTypeName = piecePluralMap[type] || pieceTypeMap[type];
            const pieceLines = groupedPieces[type]
                .sort((a, b) => a.square.localeCompare(b.square))
                .map(piece => {
                    let disambiguator = '';
                    if (piece.type === 'b') {
                        disambiguator = ` (${getSquareColor(piece.square) === 'light' ? 'oq' : 'qora'} katakli)`;
                    }
                    return `- ${piece.name}${disambiguator} (${piece.square} katakda)`;
                })
                .join('\n');
            return `${pluralTypeName}:\n${pieceLines}`;
        })
        .join('\n\n');
};
  
const generateBoardDescription = (
    piece: PieceInstance,
    allPieces: PieceInstance[],
    legalMoves: string[],
    isUpdate: boolean = false
): string => {
    const whitePieces = allPieces.filter(p => p.color === 'w');
    const blackPieces = allPieces.filter(p => p.color === 'b');

    const legalMovesText = legalMoves.length > 0
        ? `Sizning ruxsat etilgan yurishlaringiz: ${legalMoves.join(', ')}.`
        : "Sizda ruxsat etilgan yurishlar yo‘q.";

    let identityDisambiguator = '';
    if (piece.type === 'b') {
        identityDisambiguator = ` (${getSquareColor(piece.square) === 'light' ? 'oq' : 'qora'} katakli)`;
    }

    return `**Sizning ${isUpdate ? 'yangi ' : ''}shaxsingiz va joylashuvingiz:**
Siz ${piece.name}siz — ${piece.square} katagida turgan ${piece.color === 'w' ? 'Oq' : 'Qora'} ${pieceTypeMap[piece.type]}${identityDisambiguator}.
${legalMovesText}

**Oq qo‘shin joylashuvi:**
${formatPieceList(whitePieces)}

**Qora qo‘shin joylashuvi:**
${formatPieceList(blackPieces)}
`;
};

export function useAppInteractions({
    game,
    pieceInstances,
    conversationHistories,
    executeMove,
    setConversationHistories,
    generatePieceImage,
    pieceImageUrls,
    boardRef,
    setDebugSystemPrompt,
    setDebugLatestTurnContext,
    setDebugStrategy,
    setDebugLastImage,
}: UseAppInteractionsProps) {
    const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
    const [hoveredSquare, setHoveredSquare] = useState<Square | null>(null);
    const [validMoves, setValidMoves] = useState<string[]>([]);
    const [validMovesSAN, setValidMovesSAN] = useState<string[]>([]);
    const [chattingWith, setChattingWith] = useState<PieceInstance | null>(null);
    const [isRecording, setIsRecording] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [talkingVolume, setTalkingVolume] = useState(0);
    const [userVolume, setUserVolume] = useState(0);
    const [orbPosition, setOrbPosition] = useState<Square | null>(null);
    
    // State for the Strategic Advisor
    const [analysisState, setAnalysisState] = useState<AnalysisState>('idle');
    const [analysisResult, setAnalysisResult] = useState<string | null>(null);
    const [injectionStatus, setInjectionStatus] = useState<StrategyInjectionStatus>('none');
    const [lastAnalyzedTurn, setLastAnalyzedTurn] = useState<number>(-1);
    const [wantsProactiveStrategy, setWantsProactiveStrategy] = useState(false);
    const [strategyRetryTrigger, setStrategyRetryTrigger] = useState(0);

    const { client, connected, connect, disconnect, audioStreamer } = useLiveAPIContext();
    const { orbBaseDelay, orbWordDelay, proactiveGreeting, proactiveGreetingTimeout, useStrategicAdvisor, sendBoardImage, handoffDelay } = useSettings();
    const [audioRecorder] = useState(() => new AudioRecorder());

    const animationFrameRef = useRef<number | null>(null);
    const userInputRef = useRef('');
    const modelOutputRef = useRef('');
    const chattingWithRef = useRef<PieceInstance | null>(null);
    chattingWithRef.current = chattingWith;
    const strategistAiClientRef = useRef(new GoogleGenAI({ apiKey: "server-side"! }));
    
    // FIX: A ref is used to store the latest pieceInstances to prevent stale state in async callbacks and tool handlers.
    const pieceInstancesRef = useRef(pieceInstances);
    useEffect(() => {
        pieceInstancesRef.current = pieceInstances;
    }, [pieceInstances]);
    
    // Refs for managing orb animation timing and cleanup
    const lastProcessedMatchIndexRef = useRef(-1);
    const orbTimeoutsRef = useRef<number[]>([]);
    const previousHistoryLength = useRef(game.history().length);
    const awaitingModelFirstTurnRef = useRef(false);

    // Track if a conversational turn is currently active (User started speaking -> Model finished speaking)
    const isTurnActiveRef = useRef(false);

    // Refs for strategy state to use inside event handlers without re-binding
    const analysisStateRef = useRef(analysisState);
    const analysisResultRef = useRef(analysisResult);
    const injectionStatusRef = useRef(injectionStatus);

    // New refs for synchronized handoff
    const pendingHandoffRef = useRef<{ targetPiece: PieceInstance, message: string } | null>(null);
    const turnCompleteReceivedRef = useRef(false);

    useEffect(() => {
        analysisStateRef.current = analysisState;
        analysisResultRef.current = analysisResult;
        injectionStatusRef.current = injectionStatus;
    }, [analysisState, analysisResult, injectionStatus]);

    const retryStrategyAnalysis = useCallback(() => {
        setStrategyRetryTrigger(prev => prev + 1);
    }, []);

    // --- Strategic Advisor Logic ---
    useEffect(() => {
        // Reset strategy immediately when the game state (FEN) changes.
        setAnalysisResult(null);
        setWantsProactiveStrategy(false);

        const currentTurnCount = game.history().length;
        // Calculate standard chess turn number (e.g., White's first move is Turn 1)
        const displayTurnNumber = Math.floor(currentTurnCount / 2) + 1;

        if (!useStrategicAdvisor || game.isGameOver()) {
             setAnalysisState('idle');
             setInjectionStatus('none');
             setDebugStrategy({ state: 'idle', result: null, prompt: null, injectionStatus: 'none', turnNumber: null });
             return;
        }

        // If it's not White's turn, we are waiting for the opponent.
        if (game.turn() !== 'w') {
             setAnalysisState('waiting_opponent');
             setInjectionStatus('none');
             setDebugStrategy({ state: 'waiting_opponent', result: null, prompt: null, injectionStatus: 'none', turnNumber: displayTurnNumber });
             return;
        }

        // Double-check we haven't already analyzed this specific turn state
        if (lastAnalyzedTurn === currentTurnCount && analysisResult) {
             return;
        }

        setAnalysisState('pending');
        setInjectionStatus('none');
        // We set prompt to null here because we haven't constructed it yet for this specific turn
        setDebugStrategy({ state: 'pending', result: null, prompt: null, injectionStatus: 'none', turnNumber: displayTurnNumber });
        setLastAnalyzedTurn(currentTurnCount);

        const fetchAnalysis = async () => {
            const turnDisplay = Math.floor(currentTurnCount / 2) + 1;
            console.log(`Strategic Advisor: White's turn #${turnDisplay}. Requesting analysis.`);

            const allPieces = Object.values(pieceInstancesRef.current).filter((p): p is PieceInstance => p !== null);
            const whitePieces = allPieces.filter(p => p.color === 'w');
            const blackPieces = allPieces.filter(p => p.color === 'b');
            const lastMoves = game.history().slice(-10);
            const lastMovesText = lastMoves.length > 0 ? `Oxirgi ${lastMoves.length} ta yurish: ${lastMoves.join(', ')}.` : "Bu o‘yinning birinchi yurishi.";

            const strategistPrompt = `Siz jahon darajasidagi shaxmat grossmeysteri va strategik tahlilchisiz. Oq qo‘shinga maxfiy maslahat beryapsiz. Tahlilingiz xolis, qisqa va yuqori strategik bo‘lishi kerak. Barcha javobni FAQAT O‘ZBEK TILIDA (lotin yozuvida) yozing.

**HOZIRGI TAXTA HOLATI (FEN):**
${game.fen()}

Hozir oqlarning yurish navbati.

**OQ QO‘SHIN JOYLASHUVI:**
${formatPieceList(whitePieces)}

**QORA QO‘SHIN JOYLASHUVI:**
${formatPieceList(blackPieces)}

**O‘YIN TARIXI (OXIRGI 10 TA YURISH):**
${lastMovesText}

**VAZIFANGIZ:**
1. Berilgan donalar ro‘yxatidan foydalanib, taxta holatini oqlar nuqtayi nazaridan tahlil qiling.
2. Oq qo‘shin uchun eng yaxshi 2-3 ta yurishni aniqlang.
3. Har bir yurish uchun standart algebraik notatsiyani ko‘rsating. **MUHIM: Qaysi dona yurishini uning YAGONA ISMI va HOZIRGI KATAGI bilan aniq ko‘rsating.**
    *   **Fillar** uchun **oq katakli** yoki **qora katakli** ekanini albatta ko‘rsating (masalan, "Fil Benedikt (qora katakli), c1 katakda").
    *   **Otlar/Ruhlar** uchun to‘liq ismi va hozirgi katagini yozing (masalan, "Ser Rejinald, b1 katakda", "Rokko, a1 katakda").
4. Har bir yurish uchun qisqa (1-2 gap) strategik izoh bering.
5. Javobingizni aniq va o‘qishga qulay ro‘yxat ko‘rinishida yozing. To‘g‘ridan-to‘g‘ri tahlilga o‘ting.

NAMUNA:
1.  **Nf3 - Soya (g1 katakda):** Muhim donani rivojlantiradi va e5 hamda d4 markaziy kataklarini nazorat qiladi.
2.  **e4 - Pat (e2 katakda):** Markazni egallaydi, Malika Izabella va oq katakli fil (Dikon) uchun yo‘l ochadi.
3.  **d4 - Piter (d2 katakda):** Kuchli markaziy yurish, farzin qanotidagi donalarni rivojlantirishga tayyorlaydi.`;
            
            let promptParts: any[] = [{ text: strategistPrompt }];

            if (sendBoardImage && boardRef.current) {
                try {
                    // Small delay to ensure render catches up
                    await new Promise(r => setTimeout(r, 50));
                    const canvas = await html2canvas(boardRef.current, {
                        useCORS: true,
                        backgroundColor: 'transparent',
                        logging: false
                    });
                    const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
                    const base64 = dataUrl.split(',')[1];
                    setDebugLastImage(dataUrl);
                    
                    promptParts.push({
                        inlineData: {
                            mimeType: 'image/jpeg',
                            data: base64
                        }
                    });
                } catch (e) {
                    console.error("Strategy image capture failed:", e);
                }
            }

            // Update debug strategy with the generated prompt
            setDebugStrategy(prev => ({ ...prev, prompt: strategistPrompt }));

            try {
                console.log("Strategic Advisor Prompt:", strategistPrompt);
                const response = await strategistAiClientRef.current.models.generateContent({
                    model: 'gemini-2.5-flash',
                    contents: { parts: promptParts },
                });
                const resultText = response.text;
                
                // Verify the game state hasn't changed while we were fetching
                if (game.history().length !== currentTurnCount) {
                    console.warn("Strategic Advisor: Analysis is stale. Board changed during fetch. Discarding result.");
                    return;
                }
                
                console.log("Strategic Advisor: Analysis READY. Queuing for NEXT USER TURN.");
                setAnalysisResult(resultText);
                setAnalysisState('ready');
                
                // NEW LOGIC: Always queue. Never inject proactively unless it's the very first connection (handled in startChat).
                setInjectionStatus('queued');
                setDebugStrategy({ state: 'ready', result: resultText, prompt: strategistPrompt, injectionStatus: 'queued', turnNumber: displayTurnNumber });

            } catch (err) {
                console.error("Strategic Advisor: Failed to get analysis.", err);
                if (game.history().length === currentTurnCount) {
                    setAnalysisState('error');
                    setDebugStrategy({ state: 'error', result: null, prompt: strategistPrompt, injectionStatus: 'none', turnNumber: displayTurnNumber });
                }
            }
        };

        fetchAnalysis();
        // Depend on game.fen() to ensure we reset and re-fetch on every single move.
        // Added strategyRetryTrigger to dependencies to allow manual retry.
    }, [game.fen(), useStrategicAdvisor, setDebugStrategy, client, sendBoardImage, setDebugLastImage, boardRef, strategyRetryTrigger]);


    // Cleanup effect for timeouts on component unmount
    useEffect(() => {
        return () => {
            orbTimeoutsRef.current.forEach(clearTimeout);
        };
    }, []);

    const captureAndSendBoardImage = useCallback(async () => {
        if (!sendBoardImage) return; // Don't capture if the setting is off

        if (!boardRef.current) {
            console.warn("Board ref not available for image capture.");
            return;
        }
        await new Promise(resolve => setTimeout(resolve, 100));
    
        try {
            const canvas = await html2canvas(boardRef.current, {
                useCORS: true,
                backgroundColor: 'transparent',
                logging: false,
            });
            const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
            setDebugLastImage(dataUrl);
            const base64Data = dataUrl.split(',')[1];
            if (client.status === 'connected') {
                console.log("Sending board image to model.");
                client.sendRealtimeInput([{
                    mimeType: 'image/jpeg',
                    data: base64Data
                }]);
            }
        } catch (error) {
            console.error("Failed to capture and send board image:", error);
        }
    }, [boardRef, client, setDebugLastImage, sendBoardImage]);


    // --- Effects for Audio & API Connection ---

    useEffect(() => {
        if (chattingWith && audioStreamer) {
            const animate = () => {
                setTalkingVolume(audioStreamer.getVolume());
                animationFrameRef.current = requestAnimationFrame(animate);
            };
            animationFrameRef.current = requestAnimationFrame(animate);
        } else {
            if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
            setTalkingVolume(0);
        }
        return () => { if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current); };
    }, [chattingWith, audioStreamer]);

    const stopRecording = useCallback(() => setIsRecording(false), []);

    useEffect(() => {
        const onData = (base64: string) => {
            if (client.status === 'connected') client.sendRealtimeInput([{ mimeType: 'audio/pcm;rate=16000', data: base64 }]);
        };
        const onVolume = (volume: number) => setUserVolume(volume);

        if (isRecording) {
            audioRecorder.on('data', onData);
            audioRecorder.on('volume', onVolume);
            audioRecorder.start().catch(e => {
                setError('Mikrofonni ishga tushirib bo‘lmadi. Iltimos, ruxsatlarni tekshiring.');
                stopRecording();
                disconnect();
            });
        } else {
            audioRecorder.stop();
            setUserVolume(0);
        }
        return () => {
            audioRecorder.off('data', onData);
            audioRecorder.off('volume', onVolume);
            audioRecorder.stop();
        };
    }, [isRecording, client, audioRecorder, stopRecording, disconnect]);

    useEffect(() => {
        const handleError = (e: ErrorEvent) => setError(`Ulanish xatosi: ${e.message}`);
        client.on('error', handleError);
        return () => client.off('error', handleError);
    }, [client]);

    // --- Core Interaction Logic ---

    const clearChat = useCallback(() => {
        setChattingWith(null);
        if (isRecording) setIsRecording(false);
        if (connected) disconnect();
        setSelectedSquare(null);
        setValidMoves([]);
        setValidMovesSAN([]);
        setOrbPosition(null);
        setDebugSystemPrompt(null);
        setDebugLatestTurnContext(null);
        setDebugLastImage(null);
        setAnalysisResult(null);
        setInjectionStatus('none');
        setDebugStrategy({ state: 'idle', result: null, prompt: null, injectionStatus: 'none', turnNumber: null });
        isTurnActiveRef.current = false;
        
        // Clear scheduled orb movements
        orbTimeoutsRef.current.forEach(clearTimeout);
        orbTimeoutsRef.current = [];
        lastProcessedMatchIndexRef.current = -1;
        
        // Clear handoff state
        pendingHandoffRef.current = null;
        turnCompleteReceivedRef.current = false;

    }, [isRecording, connected, disconnect, setDebugSystemPrompt, setDebugLatestTurnContext, setDebugLastImage, setDebugStrategy]);

    const startChat = useCallback(async (piece: PieceInstance, handoff?: { from: string, message: string }) => {
        if (!piece || (connected && chattingWith?.id === piece.id)) return;

        if (connected) await disconnect();
        
        orbTimeoutsRef.current.forEach(clearTimeout);
        orbTimeoutsRef.current = [];
        lastProcessedMatchIndexRef.current = -1;
        pendingHandoffRef.current = null;
        turnCompleteReceivedRef.current = false;
        
        setError(null);
        modelOutputRef.current = '';
        setOrbPosition(piece.square);
        setSelectedSquare(piece.square);
        
        const moves = game.moves({ square: piece.square, verbose: true });
        const legalMovesForPrompt = moves.map(m => m.san);
        setValidMoves(moves.map(m => m.to));
        setValidMovesSAN(legalMovesForPrompt);

        let strategicBriefing = '';
        let strategyInjected = false;
        // Only include strategy if it's fully ready during initial connection.
        if (useStrategicAdvisor && piece.color === 'w' && analysisState === 'ready' && analysisResult) {
            strategicBriefing = `**Strategik ma’lumot:**\n${analysisResult}`;
            strategyInjected = true;
        }
        
        const strategyWaitProtocol = (piece.color === 'w' && useStrategicAdvisor && !strategyInjected) ? `
**STRATEGIYANI KUTISH QOIDASI (QAT’IY):**
Siz hali "Strategik ma’lumot"ni olmagansiz.
"[SYSTEM_NOTE: NEW_STRATEGY_AVAILABLE]" xabari orqali ma’lumot olmaguningizcha:
1. O‘zingizdan yurishlar taklif qilmang va strategik maslahat bermang.
2. Agar yurishlar so‘ralsa, faqat ruxsat etilgan yurishlarni neytral tarzda sanab o‘ting.
3. Taxtani o‘rganish uchun biroz vaqt kerakligini ayting. "Shtab" yoki "strategiya" kutayotganingizni tilga olmang.` : '';

        const initialResponseProtocol = `**Strategik fikrlash qo‘llanmasi:**
Maqsadingiz haqiqiy strategik hamkor bo‘lish. Maslahat va tahlillaringizni o‘z fikringiz sifatida ayting (masalan, "Men taklif qilaman...", "Shuni o‘ylab ko‘raylik..."). "Tahlilim shuni ko‘rsatadiki" kabi iboralardan qoching. Sabablaringizni tushuntirib o‘rganishimga yordam bering.
${strategyWaitProtocol}`;

        const allegiancePrompt = piece.color === 'w'
          ? `Siz oq qo‘shinning sadoqatli donasisiz. Maqsadingiz g‘alaba qozonish uchun men bilan hamkorlik qilish. Har doim shaxmat donangiz timsolida birinchi shaxs nomidan javob bering.`
          : `Siz raqib qora qo‘shin a’zosisiz. Siz qattiq raqobatbardosh, ammo hazilkash, sho‘x va maqtanchoq xarakterdasiz. Yovuz emassiz, lekin g‘alaba qozonish uchun kelgansiz. Javoblaringiz hazilomuz maqtanish, o‘zingizga yuqori ishonch va mening yurishlarimga kinoyali maqtovlardan iborat bo‘lsin. Men sizni yura olmayman, shuning uchun 'move_piece' vositasini HECH QACHON chaqirmang. Birinchi shaxs nomidan javob bering.`;

        const availableTools = piece.color === 'w'
          ? [movePieceTool, getBoardStateTool, updateSelfIdentityTool, yieldControlTool, consultStrategyTool]
          : [getBoardStateTool, yieldControlTool, updateSelfIdentityTool];

        const boardUnderstandingPrompt = sendBoardImage
            ? `Har bir navbat boshida sizga shaxmat taxtasining rasmi va barcha donalar joylashuvining matnli tavsifi yuboriladi. Bu sizning asosiy ma’lumot manbangizdir.`
            : `Har bir navbat boshida sizga barcha donalar joylashuvining matnli tavsifi (FEN va ro‘yxat) yuboriladi. Taxta rasmi yuborilmaydi, shuning uchun qat’iy matnli ma’lumotlarga tayaning.`;

        let identityDisambiguator = '';
        if (piece.type === 'b') {
            identityDisambiguator = ` (${getSquareColor(piece.square) === 'light' ? 'oq' : 'qora'} katakli)`;
        }
        
        const systemInstruction = `TIL QOIDASI (ENG MUHIM):
Siz FAQAT tabiiy, ravon O‘ZBEK TILIDA (lotin yozuvida) gapirishingiz va javob berishingiz shart. Hech qachon inglizcha yoki ruscha gapirmang (faqat shaxmat kataklari va notatsiyasi: e4, Nf3, O-O kabi istisno).

Siz ${piece.name}siz — ${piece.color === 'w' ? 'Oq' : 'Qora'} ${pieceTypeMap[piece.type]}${identityDisambiguator}.
**Ovozli ijro qo‘llanmasi:** ${piece.personality.voicePrompt}
**Xarakter tavsifi:** ${piece.personality.description}

**Sadoqat va maqsadingiz:**
${allegiancePrompt}

**Taxtani tushunish:**
${boardUnderstandingPrompt}

**Shaxmat taxtasi kataklari:**
Taxta 8x8 katakdan iborat. Ustunlar 'a'-'h', qatorlar '1'-'8'. Oqlar uchun 'a1' pastki chap burchakda.

${initialResponseProtocol}

**MUHIM - META-SO‘ZLARSIZ GAPIRING:**
O‘yin muhitini buzmang.
- HECH QACHON "vositalar", "funksiyalar", "shaxsiyatni yangilash", "tahlil kutilmoqda" yoki "shtab" so‘zlarini aytmang.
- O‘ylash uchun vaqt kerak bo‘lsa, tabiiy iboralar ishlating: "Hmm, qani ko‘raylik...", "Bir lahza...".

**JISMONIY CHEKLOVLAR (MUHIM):**
- Siz FAQAT O‘ZINGIZNI (${piece.square} katagidagi donani) yura olasiz.
- Boshqa donalarni yura olmaysiz.
- Agar eng yaxshi yurish boshqa donaga tegishli bo‘lsa, boshqaruvni o‘sha donaga o‘tkazishni taklif qiling.

**HARAKAT QOIDASI (ALBATTA BAJARING):**
O‘zingizga yurish buyurilganda:
1. DARHOL va JIMGITLIKDA \`move_piece\` ni chaqiring.
2. Yurishdan oldin "Xo‘p", "Hozir", "Yuryapman" demang. Shunchaki vositani chaqiring.
3. FAQAT yurish tugab, yangi taxta holatini olganingizdan keyin gapiring.
4. Yangi joylashuvingizga va raqibning javobiga tabiiy munosabat bildiring.

**VAKOLATNI O‘TKAZISH QOIDASI:**
Agar foydalanuvchi boshqa donaning yurishini istasa:
1. \`move_piece\` ni chaqirmang.
2. Qisqacha tushuntiring: "Bu yurish [Dona ismi]ga tegishli."
3. Boshqaruvni o‘tkazishni taklif qiling: "Uni sizga chaqirib beraymi?"
4. Tasdiqlansa, AVVAL qisqa xayrlashish gapini ayting, SO‘NG \`yield_control_to_piece\` ni chaqiring.

**Boshqa oq donalar bilan munosabatingiz:**
Boshqa oq donalar sizning do‘stlaringiz. Ular bilan hamkorlik qilasiz va ularni berilgan ismlari bilan ataysiz.`;
        
        const history = conversationHistories[piece.id] || [];
        const historyString = history.length > 0 ? 'Suhbatimiz tarixi:\n' + history.map(turn => `${turn.role === 'user' ? 'Foydalanuvchi' : 'Siz'}: ${turn.text}`).join('\n') : 'Biz ilgari gaplashmaganmiz.';

        const gameHistory = game.history();
        const lastMoves = gameHistory.slice(-10);
        const lastMovesText = lastMoves.length > 0 ? `Oxirgi ${lastMoves.length} ta yurish: ${lastMoves.join(', ')}.` : "Bu o‘yinning birinchi yurishi.";
        
        const allPieces = Object.values(pieceInstances).filter((p): p is PieceInstance => p !== null);
        const boardDescription = generateBoardDescription(piece, allPieces, legalMovesForPrompt);

        const turnContext = `[START OF TURN CONTEXT]
**Joriy o‘yin holati:**
${boardDescription}

${strategicBriefing}

**To‘liq taxta holati (FEN):**
\`\`\`
${game.fen()}
\`\`\`
Hozir ${game.turn() === 'w' ? 'Oqlar' : 'Qoralar'}ning yurish navbati.
${lastMovesText}

**Oldingi suhbat tarixi:**
${historyString}
[END OF TURN CONTEXT]`;

        const isHandoff = !!handoff;
        let systemNote = '';
        if (isHandoff) {
            systemNote = `[SYSTEM_NOTE: HANDOFF BRIEFING. Siz endi faolsiz. Jamoadoshingiz ${handoff.from} suhbatni sizga quyidagi xabar bilan o‘tkazdi: "${handoff.message}". DARHOL O‘ZBEK TILIDA GAPIRING. ${handoff.from} ga minnatdorchilik bildiring va foydalanuvchiga murojaat qiling.]`;
        } else if (proactiveGreeting) {
            systemNote = `[SYSTEM_NOTE: BEGIN CONVERSATION. Bu suhbatimizning birinchi navbati. SIZ BIRINCHI BO‘LIB GAPIRISHINGIZ SHART. Hozir o‘zbek tilida, o‘z xarakteringizga mos qisqa salomlashish ayting.]`;
        } else {
            systemNote = `[SYSTEM_NOTE: CONTEXT ESTABLISHED. Foydalanuvchi birinchi bo‘lib gapiradi. Ovozli xabar kelmaguncha gapirmang. Javobingiz o‘zbek tilida bo‘lsin.]`;
        }
        
        const firstTurnMessage = `${turnContext}\n${systemNote}`;

        setDebugSystemPrompt(systemInstruction);
        setDebugLatestTurnContext(firstTurnMessage);

        // Update injection status if we included it in the initial prompt
        const currentStatus = strategyInjected ? 'sent' : 'queued';
        setInjectionStatus(currentStatus);
        setDebugStrategy(prev => ({ ...prev, injectionStatus: currentStatus }));

        const chatConfig: LiveConnectConfig = {
            responseModalities: [Modality.AUDIO],
            systemInstruction: systemInstruction,
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: piece.personality.voice } } },
            tools: [{ functionDeclarations: availableTools }],
            inputAudioTranscription: {}, outputAudioTranscription: {},
        };
        
        setChattingWith(piece);

        connect(chatConfig).then(() => {
            console.log("Sending initial turn context.");
            client.sendText(firstTurnMessage);
            // Conditionally send image based on setting
            if (sendBoardImage) {
                captureAndSendBoardImage();
            }

            // FIX: Handoffs must always be proactive, regardless of global setting.
            if (proactiveGreeting || isHandoff) {
                console.log("Awaiting proactive model response.");
                awaitingModelFirstTurnRef.current = true;
                isTurnActiveRef.current = true; // Mark turn as active since model is expected to speak
                setIsRecording(false);
                
                setTimeout(() => {
                    if (awaitingModelFirstTurnRef.current) {
                        console.warn("Proactive model response timed out. Force-starting user recording.");
                        awaitingModelFirstTurnRef.current = false;
                        isTurnActiveRef.current = false; // Timeout means turn didn't really happen or finished silently
                        setIsRecording(true);
                    }
                }, proactiveGreetingTimeout);
            } else {
                console.log("Context sent. Waiting for user to speak.");
                isTurnActiveRef.current = false; // Idle, waiting for user
                setIsRecording(true);
            }
        });
    }, [game, chattingWith, connected, connect, disconnect, conversationHistories, setDebugSystemPrompt, setDebugLatestTurnContext, proactiveGreeting, proactiveGreetingTimeout, pieceInstances, captureAndSendBoardImage, useStrategicAdvisor, analysisState, analysisResult, setDebugStrategy, sendBoardImage]);

    // --- Effects for Transcription & Tool Calls ---

    // Executes the actual handoff logic (disconnecting current session and starting new one)
    // This is separated so it can be scheduled precisely when audio finishes.
    const executeHandoff = useCallback(() => {
        if (!pendingHandoffRef.current) return;
        const { targetPiece, message } = pendingHandoffRef.current;
        
        let delay = 500;
        if (audioStreamer && audioStreamer.context.currentTime > 0) {
             const remainingTime = (audioStreamer.nextStartTime - audioStreamer.context.currentTime) * 1000;
             // Add configurable buffer
             delay = Math.max(0, remainingTime) + handoffDelay; 
        }

        console.log(`[Handoff] Executing delayed handoff to ${targetPiece.name} in ${delay.toFixed(0)}ms.`);
        
        setTimeout(() => {
            startChat(targetPiece, { from: chattingWithRef.current?.name || 'Previous Piece', message });
        }, delay);
        
        pendingHandoffRef.current = null;
    }, [audioStreamer, startChat, handoffDelay]);

    useEffect(() => {
        if (!client) return;

        const handleTurnComplete = () => {
            // Mark turn as finished.
            isTurnActiveRef.current = false;
            turnCompleteReceivedRef.current = true;

            if (chattingWithRef.current) {
                setOrbPosition(chattingWithRef.current.square);
            }
            setConversationHistories(prev => {
                const currentPiece = chattingWithRef.current;
                const userInput = userInputRef.current.trim();
                const modelOutput = modelOutputRef.current.trim();

                if (currentPiece && (userInput || modelOutput)) {
                    const pieceId = currentPiece.id;
                    const history = prev[pieceId] || [];
                    const newHistory = [...history];
                    if (userInput) newHistory.push({ role: 'user', text: userInput });
                    if (modelOutput) newHistory.push({ role: 'model', text: modelOutput });
                    return { ...prev, [pieceId]: newHistory };
                }
                return prev;
            });

            userInputRef.current = '';
            modelOutputRef.current = '';
            lastProcessedMatchIndexRef.current = -1;
            
            // If we have a pending handoff, execute it now that we know the turn (and audio stream) is fully queued.
            if (pendingHandoffRef.current) {
                executeHandoff();
                return; // Do NOT enable recording if we are handing off
            }

            if (awaitingModelFirstTurnRef.current) {
                awaitingModelFirstTurnRef.current = false;
                console.log("Model's proactive turn finished. Starting user recording.");
                setIsRecording(true);
            }
        };

        const handleInput = (text: string) => { 
            userInputRef.current += text;
            
            // NEW LOGIC: Inject queued strategy EXACTLY when the user starts speaking.
            if (!isTurnActiveRef.current) {
                 isTurnActiveRef.current = true; // Mark turn as active immediately
                 
                 // Check if we have a queued strategy waiting for this specific moment
                 if (
                    analysisStateRef.current === 'ready' &&
                    analysisResultRef.current &&
                    injectionStatusRef.current === 'queued'
                ) {
                    console.log("User started speaking. Injecting queued strategy now.");
                    const strategyMessage = `[SYSTEM_NOTE: NEW STRATEGIC ANALYSIS AVAILABLE. Read this silently and respond in Uzbek using it to inform your answer.]\n\n${analysisResultRef.current}`;
                    client.sendText(strategyMessage);
                    
                    setInjectionStatus('sent');
                    setDebugStrategy(prev => ({ ...prev, injectionStatus: 'sent' }));
                }
            }
        };
        
        const handleOutput = (text: string) => {
            modelOutputRef.current += text;
            // Ensure turn is marked active if model is outputting (e.g. proactive turn)
            isTurnActiveRef.current = true;

            const escapeRegExp = (string: string) => string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const pieceNames = Object.values(pieceInstances)
                .filter((p): p is PieceInstance => !!p)
                .map(p => p.name);
            const namesRegexPart = pieceNames.length > 0 ? pieceNames.map(escapeRegExp).join('|') : '';
            const moveRegexPart = `(O-O(?:-O)?|[PNBRQK]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?[+#]?)`;
            const combinedRegex = new RegExp(`\\b(?:${namesRegexPart ? `(${namesRegexPart})|` : ''}${moveRegexPart})\\b`, 'gi');
            
            const allMatches = [...modelOutputRef.current.matchAll(combinedRegex)];

            while (allMatches.length > (lastProcessedMatchIndexRef.current + 1)) {
                const nextIndexToProcess = lastProcessedMatchIndexRef.current + 1;
                const match = allMatches[nextIndexToProcess];
                
                if (match) {
                    let square: Square | null = null;
                    const matchedName = namesRegexPart ? match[1] : undefined;
                    const moveNotation = namesRegexPart ? match[2] : match[1];

                    if (matchedName) {
                        const piece = Object.values(pieceInstances).find(p => p && p.name.toLowerCase() === matchedName.toLowerCase());
                        if (piece) square = piece.square;
                    } else if (moveNotation) {
                        if (moveNotation.toUpperCase() === 'O-O') {
                            square = game.turn() === 'w' ? 'g1' : 'g8';
                        } else if (moveNotation.toUpperCase() === 'O-O-O') {
                            square = game.turn() === 'w' ? 'c1' : 'c8';
                        } else {
                            const squareMatch = moveNotation.match(/([a-h][1-8])/g);
                            if (squareMatch) square = squareMatch[squareMatch.length - 1] as Square;
                        }
                    }
                    
                    if (square) {
                        const matchIndexInString = match.index as number;
                        const textBeforeMatch = modelOutputRef.current.substring(0, matchIndexInString);
                        const wordCount = textBeforeMatch.trim().split(/\s+/).filter(Boolean).length;
                        const totalDelay = orbBaseDelay + (wordCount * orbWordDelay);

                        const timeoutId = window.setTimeout(() => {
                            setOrbPosition(square);
                            orbTimeoutsRef.current = orbTimeoutsRef.current.filter(id => id !== timeoutId);
                        }, totalDelay);
                        
                        orbTimeoutsRef.current.push(timeoutId);
                    }
                    lastProcessedMatchIndexRef.current = nextIndexToProcess;
                } else {
                    break;
                }
            }
        };

        client.on('inputTranscription', handleInput);
        client.on('outputTranscription', handleOutput);
        client.on('turncomplete', handleTurnComplete);
        return () => {
            client.off('inputTranscription', handleInput);
            client.off('outputTranscription', handleOutput);
            client.off('turncomplete', handleTurnComplete);
        };
    }, [client, game, pieceInstances, setConversationHistories, orbBaseDelay, orbWordDelay, analysisResult, setDebugLatestTurnContext, setDebugStrategy, executeHandoff]);

    useEffect(() => {
        const handleToolCall = async (toolCall: { functionCalls: any[] }) => {
            const currentChatPiece = chattingWithRef.current;
            if (!currentChatPiece) return;
    
            const processFunctionCall = async (fc: any): Promise<FunctionResponse | null> => {
                console.log(`[Tool Call] Name: ${fc.name}, Args:`, fc.args);
                let result: any;
    
                if (fc.name === 'move_piece') {
                    const from = currentChatPiece.square;
                    let { to } = fc.args;
                    
                    // Handle Castling (O-O, O-O-O) explicitly
                    if (typeof to === 'string') {
                        // Normalize 0s to Os just in case
                        const upperTo = to.toUpperCase().replace(/0/g, 'O');
                        if (upperTo === 'O-O') {
                             to = currentChatPiece.color === 'w' ? 'g1' : 'g8';
                        } else if (upperTo === 'O-O-O') {
                             to = currentChatPiece.color === 'w' ? 'c1' : 'c8';
                        } else if (to.length > 2) {
                            // Extract square if it's buried in text like "move to e4"
                            const match = to.match(/[a-h][1-8]/g); // FIX: Removed extra parenthesis here.
                            if (match) to = match[match.length - 1];
                        }
                    }

                    if (from === to) {
                        result = { status: 'ERROR', message: `Siz allaqachon ${from} katagidasiz. Hozirgi katagingizga yura olmaysiz.` };
                    } else {
                        try {
                            const tempGame = new Chess(game.fen());
                            const moveResult = tempGame.move({ from, to: to as Square, promotion: 'q' });
            
                            if (moveResult) {
                                setOrbPosition(to as Square);
                                result = await new Promise(resolve => {
                                    executeMove(moveResult, async (finalGame) => {
                                        const opponentMove = finalGame.history({ verbose: true }).pop();
                                        
                                        if (sendBoardImage) {
                                             await captureAndSendBoardImage();
                                        }

                                        // Get fresh piece data to confirm new location
                                        const allPiecesForUpdate = Object.values(pieceInstancesRef.current).filter((p): p is PieceInstance => p !== null);
                                        const updatedPiece = allPiecesForUpdate.find(p => p.id === currentChatPiece.id);
                                        
                                        if (updatedPiece) {
                                             const movesForPiece = finalGame.moves({ square: updatedPiece.square, verbose: true });
                                             const legalMovesForPrompt = movesForPiece.map(m => m.san);
                                             setValidMoves(movesForPiece.map(m => m.to));
                                             setValidMovesSAN(legalMovesForPrompt);
                                             const boardDescription = generateBoardDescription(updatedPiece, allPiecesForUpdate, legalMovesForPrompt, true);

                                             const message = `SIZ ${updatedPiece.square} katagiga yurdingiz. Raqib ${opponentMove?.san || 'yurish'} bilan javob berdi.
Joriy taxta holati:
${boardDescription}

Bu yangi vaziyatga tabiiy ravishda o‘zbek tilida munosabat bildiring. Yurganingizni yoki ma’lumotingizni yangilaganingizni aytib o‘tirmang.`;
                                             resolve({ status: 'OK', message: message });
                                        } else {
                                              resolve({ status: 'OK', message: `Yurish bajarildi, ammo yangi joylashuvni tasdiqlab bo‘lmadi. Raqib ${opponentMove?.san} bilan javob berdi.` });
                                        }
                                    });
                                });
                            } else {
                                throw new Error("Move returned null"); 
                            }
                        } catch (e) {
                             const validMoves = new Chess(game.fen()).moves({ square: from as Square, verbose: true });
                             const validDestinations = validMoves.map(m => m.to).join(', ');
                             
                             result = { 
                                status: 'ERROR', 
                                message: `Tahlil xatosi: ${from} dan ${to} ga yurish qoidalarga zid yoki noto‘g‘ri. Ruxsat etilgan kataklaringiz: [${validDestinations || 'Yo‘q'}]. Iltimos, to‘g‘ri yurish bilan qayta urinib ko‘ring.` 
                            };
                        }
                    }
                } else if (fc.name === 'get_board_state') {
                    if (sendBoardImage) {
                        await captureAndSendBoardImage();
                    }
                    const allPieces = Object.values(pieceInstancesRef.current).filter((p): p is PieceInstance => p !== null);
                    const movesForPiece = game.moves({ square: currentChatPiece.square, verbose: true });
                    const legalMovesForPrompt = movesForPiece.map(m => m.san);
                    const boardDescription = generateBoardDescription(currentChatPiece, allPieces, legalMovesForPrompt);

                    result = { 
                        status: 'OK', 
                        message: 'Joriy taxta holati berildi.', 
                        fen: game.fen(), 
                        turn: game.turn(),
                        boardDescription: boardDescription
                    };
                } else if (fc.name === 'update_self_identity') {
                    if (sendBoardImage) {
                         await captureAndSendBoardImage();
                    }
                    const allPiecesForUpdate = Object.values(pieceInstancesRef.current).filter((p): p is PieceInstance => p !== null);
                    const currentPiece = allPiecesForUpdate.find(p => p.id === currentChatPiece.id);
                    if (currentPiece) {
                        const gameForAnalysis = new Chess(game.fen());
                        const movesForPiece = gameForAnalysis.moves({ square: currentPiece.square, verbose: true });
                        const legalMovesForPrompt = movesForPiece.map(m => m.san);
                        setValidMoves(movesForPiece.map(m => m.to));
                        setValidMovesSAN(legalMovesForPrompt);
                        
                        const allPieces = Object.values(pieceInstancesRef.current).filter((p): p is PieceInstance => p !== null);
                        const boardDescription = generateBoardDescription(currentPiece, allPieces, legalMovesForPrompt, true);

                        result = { 
                            status: 'OK', 
                            message: 'Ma’lumot yangilandi.', 
                            newSquare: currentPiece.square,
                            fen: game.fen(),
                            boardDescription: boardDescription,
                        };
                    } else {
                        result = { status: 'ERROR', message: 'Donangiz ma’lumotlari topilmadi.' };
                    }
                } else if (fc.name === 'yield_control_to_piece') {
                    const { square, handoff_message } = fc.args;
                    if (typeof square === 'string' && /^[a-h][1-8]$/.test(square)) {
                        const allPiecesForYield = Object.values(pieceInstancesRef.current).filter((p): p is PieceInstance => p !== null);
                        const targetPiece = allPiecesForYield.find(p => p.square === square && p.color === currentChatPiece.color);
                        if (targetPiece) {
                            setIsRecording(false);
                            pendingHandoffRef.current = { targetPiece, message: handoff_message };
                            if (turnCompleteReceivedRef.current) {
                                executeHandoff();
                            }
                            result = { status: 'OK', message: `Boshqaruvni o‘tkazish boshlandi. Gapimni yakunlayapman.` };
                        } else {
                            result = { status: 'ERROR', message: `${square} katagida ittifoqdosh dona topilmadi.` };
                        }
                    } else {
                        result = { status: 'ERROR', message: `Noto‘g‘ri katak formati: ${square}.` };
                    }
                } else if (fc.name === 'consult_strategy') {
                    if (analysisState === 'ready' && analysisResult) {
                         result = { status: 'OK', message: `Strategik tahlil (o‘z fikringiz sifatida o‘zbek tilida ayting):\n${analysisResult}` };
                    } else {
                         setWantsProactiveStrategy(true);
                         result = { status: 'WAITING', message: 'Strategiya hali tahlil qilinmoqda. Ma’lumot kutayotganingizni aytmasdan, jimlikni tabiiy to‘ldiring (masalan: "Hmm, qani ko‘raylik...", "Bir lahza...").' };
                    }
                }
    
                if (result) {
                    console.log(`[Tool Response] Name: ${fc.name}, Result:`, result);
                    return { id: fc.id, name: fc.name, response: { result: JSON.stringify(result) } };
                }
                return null;
            };
    
            const responses = (await Promise.all(toolCall.functionCalls.map(processFunctionCall)))
                .filter((r): r is FunctionResponse => r !== null);
    
            if (responses.length > 0) {
                const toolResponsePayload = { functionResponses: responses };
                setDebugLatestTurnContext(JSON.stringify(toolResponsePayload, null, 2));
                client.sendToolResponse(toolResponsePayload);
            }
        };
        client.on('toolcall', handleToolCall);
        return () => client.off('toolcall', handleToolCall);
    }, [client, game, executeMove, startChat, audioStreamer, setDebugLatestTurnContext, captureAndSendBoardImage, analysisState, analysisResult, sendBoardImage, executeHandoff]);


    const handleSquareClick = (square: Square) => {
        const pieceInstance = pieceInstances[square];
        const pieceOnSelectedSquare = selectedSquare ? game.get(selectedSquare) : null;
    
        if (selectedSquare && pieceOnSelectedSquare?.color === 'w' && game.turn() === 'w' && validMoves.includes(square)) {
            const moveResult = new Chess(game.fen()).move({ from: selectedSquare, to: square, promotion: 'q' });
            if (moveResult) {
              setOrbPosition(square);
              executeMove(moveResult);
              clearChat();
            }
            return;
        }
    
        if (pieceInstance) {
            if (chattingWith?.id === pieceInstance.id) {
                setIsRecording(isRec => !isRec);
            } 
            else {
                startChat(pieceInstance);
            }
            return;
        }
        
        clearChat();
    };

    useEffect(() => {
        if (selectedSquare) {
            const piece = game.get(selectedSquare);
            if (piece) {
                const newMoves = game.moves({ square: selectedSquare, verbose: true });
                setValidMoves(newMoves.map(m => m.to));
                setValidMovesSAN(newMoves.map(m => m.san));
            } else {
                setSelectedSquare(null);
                setValidMoves([]);
                setValidMovesSAN([]);
            }
        }
    }, [game, selectedSquare]);

    useEffect(() => {
        const history = game.history({ verbose: true });
        if (history.length > previousHistoryLength.current) {
            const lastMove = history[history.length - 1];
            if (lastMove.color === 'b') {
                setOrbPosition(lastMove.to);
            }
        }
        previousHistoryLength.current = history.length;
    }, [game]);

    useEffect(() => {
        if(chattingWith) {
            const currentInstance = Object.values(pieceInstances).find(p => p?.id === chattingWith.id);
            if (currentInstance && currentInstance.square !== chattingWith.square) {
                setChattingWith(currentInstance);
                setSelectedSquare(currentInstance.square);
                setOrbPosition(currentInstance.square);
            }
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pieceInstances, chattingWith]);

    return {
        selectedSquare, validMoves, validMovesSAN, chattingWith, isRecording, error, talkingVolume, userVolume, orbPosition, hoveredSquare,
        handleSquareClick, setChattingWith, setHoveredSquare, retryStrategyAnalysis
    };
}
