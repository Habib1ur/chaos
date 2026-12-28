import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  DOODL_PALETTE,
  type DoodlPoint,
  type DoodlPrivateState,
  type DoodlState,
  type DoodlStroke,
  type DoodlTool,
  type RoomState,
} from '@chaos/shared';
import { ArcadeButton, ArcadeCard } from '../arcade/ArcadeUI';
import { showArcadeAlert } from '../arcade/ArcadeAlertHost';
import { CountdownTimer } from '../arcade/CountdownTimer';
import {
  DOODL_FILLABLE_SHAPES,
  DOODL_SHAPE_TOOLS,
  DoodlCanvasSurface,
} from './DoodlCanvasSurface';
import { getChaosSocket } from '../../lib/socket';
import { chaosSound } from '../../lib/sound';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';

type DockTab = 'draw' | 'shapes' | 'colors' | 'brush';

const DRAW_TOOL_LIST: Array<{
  id: DoodlTool;
  label: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
}> = [
  { id: 'pencil', label: 'Pencil', icon: 'pencil' },
  { id: 'marker', label: 'Marker', icon: 'brush' },
  { id: 'spray', label: 'Spray', icon: 'sparkles' },
  { id: 'fill', label: 'Fill', icon: 'color-fill' },
  { id: 'eraser', label: 'Eraser', icon: 'backspace-outline' },
];

const SHAPE_TOOL_LIST: Array<{
  id: DoodlTool;
  label: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
}> = [
  { id: 'line', label: 'Line', icon: 'remove-outline' },
  { id: 'arrow', label: 'Arrow', icon: 'arrow-forward-outline' },
  { id: 'rect', label: 'Rect', icon: 'square-outline' },
  { id: 'circle', label: 'Circle', icon: 'ellipse-outline' },
  { id: 'triangle', label: 'Tri', icon: 'triangle-outline' },
  { id: 'star', label: 'Star', icon: 'star-outline' },
];

const QUICK_COLORS = [
  '#111111',
  '#FFFFFF',
  '#E63946',
  '#F97316',
  '#FACC15',
  '#16A34A',
  '#2563EB',
  '#9333EA',
] as const;

const BRUSH_PRESETS = [3, 6, 12, 20, 32, 44] as const;
const OPACITY_PRESETS = [
  { l: '100%', v: 1 },
  { l: '70%', v: 0.7 },
  { l: '40%', v: 0.4 },
  { l: '20%', v: 0.2 },
] as const;

interface Props {
  room: RoomState;
  state: DoodlState;
  priv: DoodlPrivateState | null;
  playerId: string | null;
  isHost: boolean;
  header?: React.ReactNode;
}

export function DoodlView({ room, state, priv, playerId, isHost, header }: Props) {
  const socket = getChaosSocket();
  const { width, height } = useWindowDimensions();

  const [fullscreen, setFullscreen] = useState(false);
  const [fsToolsOpen, setFsToolsOpen] = useState(true);
  const [measureNonce, setMeasureNonce] = useState(0);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [isGuessFocused, setIsGuessFocused] = useState(false);

  const isDrawer = state.currentDrawerId === playerId;
  const canDraw = isDrawer && state.phase === 'DRAWING';
  const hasGuessed = Boolean(playerId && state.guessedPlayerIds.includes(playerId));
  const showGuessDock = !isDrawer && state.phase === 'DRAWING';
  const allowCustomWord =
    room.settings.doodlSettings?.allowCustomPlayerWord !== false;

  // Dramatically enlarged distortion-free canvas dimensions
  const inlineW = Math.max(240, Math.min(width - 8, 600));
  const inlineH = canDraw
    ? Math.min(Math.round(inlineW * 0.92), Math.round(height * 0.48))
    : showGuessDock && keyboardHeight > 0
      ? Math.max(190, Math.min(Math.round(inlineW * 0.82), height - keyboardHeight - 210))
      : Math.min(Math.round(inlineW * 0.85), Math.round(height * 0.44));

  const fsW = Math.max(260, width - 8);
  const fsH = canDraw
    ? fsToolsOpen
      ? Math.max(290, Math.round(height * 0.48))
      : Math.max(380, Math.round(height * 0.7))
    : Math.max(260, Math.min(Math.round(fsW * 0.95), height - keyboardHeight - 190));

  const canvasW = Math.round(fullscreen ? fsW : inlineW);
  const canvasH = Math.round(fullscreen ? fsH : inlineH);

  const [committedStrokes, setCommittedStrokes] = useState<DoodlStroke[]>([]);
  const [remoteActiveStrokes, setRemoteActiveStrokes] = useState<Record<string, DoodlStroke>>({});
  const [redoCount, setRedoCount] = useState(0);
  const [tool, setTool] = useState<DoodlTool>('pencil');
  const [dockTab, setDockTab] = useState<DockTab>('draw');
  const [brushColor, setBrushColor] = useState<string>(DOODL_PALETTE[0].hex);
  const [recentColors, setRecentColors] = useState<string[]>([
    DOODL_PALETTE[0].hex,
    '#E65C68',
    '#3478F6',
    '#16A36A',
    '#F59E0B',
  ]);
  const [brushSize, setBrushSize] = useState<number>(8);
  const [opacity, setOpacity] = useState<number>(1);
  const [shapeFilled, setShapeFilled] = useState(false);
  const [mirrorMode, setMirrorMode] = useState(false);
  const [showGrid, setShowGrid] = useState(false);
  const [customWordInput, setCustomWordInput] = useState('');
  const [guessText, setGuessText] = useState('');
  const [feedback, setFeedback] = useState<{ status: string; message: string } | null>(
    null
  );

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const guessInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const fsGuessInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const remoteActiveRef = useRef<Record<string, DoodlStroke>>({});

  const selectColor = (hex: string) => {
    const clean = hex.toUpperCase();
    if (tool === 'eraser') setTool('pencil');
    setBrushColor(clean);
    setRecentColors((prev) =>
      [clean, ...prev.filter((c) => c.toUpperCase() !== clean)].slice(0, 6)
    );
  };

  const handleDrawingLockChange = useCallback((locked: boolean) => {
    scrollRef.current?.setNativeProps({ scrollEnabled: !locked });
  }, []);

  const handleCommitStroke = useCallback((stroke: DoodlStroke) => {
    setCommittedStrokes((prev) => [...prev.filter((s) => s.id !== stroke.id), stroke]);
    setRedoCount(0);
  }, []);

  const handleStrokeStartEmit = useCallback(
    (stroke: DoodlStroke) => {
      const pt = stroke.points[0];
      if (!pt) return;
      socket.emit('doodl:drawing:start', {
        id: stroke.id,
        tool: stroke.tool,
        color: stroke.color,
        size: stroke.size,
        point: pt,
        filled: stroke.filled,
        opacity: stroke.opacity,
        mirror: stroke.mirror,
      });
    },
    [socket]
  );

  const handleStrokeMoveEmit = useCallback(
    (strokeId: string, point: DoodlPoint) => {
      socket.emit('doodl:drawing:move', { strokeId, point });
    },
    [socket]
  );

  const handleStrokeEndEmit = useCallback(
    (strokeId: string) => {
      socket.emit('doodl:drawing:end', { strokeId });
    },
    [socket]
  );

  const handleUndo = () => {
    if (committedStrokes.length === 0) return;
    triggerHaptic('light');
    setCommittedStrokes((prev) => prev.slice(0, -1));
    setRedoCount((c) => c + 1);
    socket.emit('doodl:drawing:undo');
  };

  const handleRedo = () => {
    if (redoCount === 0) return;
    triggerHaptic('light');
    setRedoCount((c) => Math.max(0, c - 1));
    socket.emit('doodl:drawing:redo');
  };

  const handleClear = () => {
    const doClear = () => {
      triggerHaptic('medium');
      setCommittedStrokes([]);
      remoteActiveRef.current = {};
      setRemoteActiveStrokes({});
      setRedoCount(0);
      socket.emit('doodl:drawing:clear');
    };
    if (committedStrokes.length >= 3) {
      showArcadeAlert({
        title: 'Clear Canvas?',
        message: 'This will erase the entire drawing for everyone.',
        tone: 'warning',
        icon: 'trash-outline',
        buttons: [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Clear', style: 'destructive', onPress: doClear },
        ],
      });
      return;
    }
    doClear();
  };

  // Track keyboard height on Android so the pinned guess box always rides above the keyboard
  useEffect(() => {
    const showEv = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEv = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const s1 = Keyboard.addListener(showEv, (e) => {
      setKeyboardHeight(e.endCoordinates?.height ?? 0);
    });
    const s2 = Keyboard.addListener(hideEv, () => {
      setKeyboardHeight(0);
    });
    return () => {
      s1.remove();
      s2.remove();
    };
  }, []);

  useEffect(() => {
    if (!canDraw) {
      scrollRef.current?.setNativeProps({ scrollEnabled: true });
    }
  }, [canDraw]);

  useEffect(() => {
    const showFeedback = (fb: { status: string; message: string }) => {
      setFeedback(fb);
      if (fb.status === 'correct') {
        triggerHaptic('success');
        chaosSound.chime();
      } else if (fb.status === 'close') {
        triggerHaptic('light');
        chaosSound.click();
      } else {
        triggerHaptic('light');
      }
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = setTimeout(() => {
        setFeedback((cur) => (cur?.message === fb.message ? null : cur));
      }, 3000);
    };

    const onStart = (stroke: DoodlStroke) => {
      if (!stroke?.id || !Array.isArray(stroke.points)) return;
      if (stroke.tool === 'fill') {
        setCommittedStrokes((prev) => [...prev.filter((s) => s.id !== stroke.id), stroke]);
        return;
      }
      const next = { ...remoteActiveRef.current, [stroke.id]: stroke };
      remoteActiveRef.current = next;
      setRemoteActiveStrokes(next);
    };

    const onMove = ({ strokeId, point }: { strokeId: string; point: DoodlPoint }) => {
      if (!strokeId || !point) return;
      const existing = remoteActiveRef.current[strokeId];
      if (existing) {
        const nextPoints = DOODL_SHAPE_TOOLS.has(existing.tool)
          ? [existing.points[0] ?? point, point]
          : [...existing.points, point];
        const next = {
          ...remoteActiveRef.current,
          [strokeId]: { ...existing, points: nextPoints },
        };
        remoteActiveRef.current = next;
        setRemoteActiveStrokes(next);
        return;
      }
      setCommittedStrokes((prev) =>
        prev.map((s) => {
          if (s.id !== strokeId) return s;
          const nextPoints = DOODL_SHAPE_TOOLS.has(s.tool)
            ? [s.points[0] ?? point, point]
            : [...s.points, point];
          return { ...s, points: nextPoints };
        })
      );
    };

    const onEnd = ({ strokeId }: { strokeId?: string }) => {
      if (!strokeId) return;
      const finished = remoteActiveRef.current[strokeId];
      if (!finished) return;
      const copy = { ...remoteActiveRef.current };
      delete copy[strokeId];
      remoteActiveRef.current = copy;
      setRemoteActiveStrokes(copy);
      setCommittedStrokes((prev) => [...prev.filter((s) => s.id !== strokeId), finished]);
    };

    const onSync = ({ strokes: synced }: { strokes: DoodlStroke[] }) => {
      remoteActiveRef.current = {};
      setRemoteActiveStrokes({});
      setCommittedStrokes(Array.isArray(synced) ? synced : []);
    };

    const onClear = () => {
      remoteActiveRef.current = {};
      setRemoteActiveStrokes({});
      setCommittedStrokes([]);
      setRedoCount(0);
    };

    socket.on('doodl:drawing:start', onStart);
    socket.on('doodl:drawing:move', onMove);
    socket.on('doodl:drawing:end', onEnd);
    socket.on('doodl:drawing:sync', onSync);
    socket.on('doodl:drawing:clear', onClear);
    socket.on('doodl:guess:feedback', showFeedback);

    socket.emit('game:action', { action: 'sync' });

    return () => {
      socket.off('doodl:drawing:start', onStart);
      socket.off('doodl:drawing:move', onMove);
      socket.off('doodl:drawing:end', onEnd);
      socket.off('doodl:drawing:sync', onSync);
      socket.off('doodl:drawing:clear', onClear);
      socket.off('doodl:guess:feedback', showFeedback);
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    };
  }, [socket]);

  useEffect(() => {
    if (state.phase === 'WORD_SELECTION') {
      remoteActiveRef.current = {};
      setRemoteActiveStrokes({});
      setCommittedStrokes([]);
      setRedoCount(0);
      setFeedback(null);
      setCustomWordInput('');
      setGuessText('');
      setFullscreen(false);
    } else if (state.phase === 'ROUND_END') {
      chaosSound.reveal();
      setFullscreen(false);
    }
  }, [state.phase, state.round, state.currentDrawerId]);

  useEffect(() => {
    if (state.phase !== 'DRAWING' || !state.endsAt) return;
    const interval = setInterval(() => {
      const secs = Math.ceil((state.endsAt! - Date.now()) / 1000);
      if (secs > 0 && secs <= 5) {
        chaosSound.tick();
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [state.phase, state.endsAt]);

  const submitGuess = (keepFsFocus = false) => {
    const clean = guessText.trim();
    if (!clean) return;
    socket.emit('game:submit', { guess: clean }, (res) => {
      if (res?.ok) {
        setGuessText('');
      } else if (res?.error) {
        setFeedback({ status: 'blocked', message: res.error });
      }
      requestAnimationFrame(() => {
        if (keepFsFocus) fsGuessInputRef.current?.focus();
        else guessInputRef.current?.focus();
      });
    });
  };

  const selectWord = (word: string) => {
    const clean = word.trim();
    if (clean.length < 2) return;
    triggerHaptic('medium');
    socket.emit('game:action', {
      action: 'select-word',
      data: { word: clean },
    });
  };

  const spacedHint = state.wordHint
    ? `${state.wordHint.split('').join(' ')} (${state.wordLength})`
    : `${state.wordLength} letters`;

  const renderCanvas = () => (
    <DoodlCanvasSurface
      canvasW={canvasW}
      canvasH={canvasH}
      canDraw={canDraw}
      playerId={playerId ?? ''}
      tool={tool}
      brushColor={brushColor}
      brushSize={brushSize}
      opacity={opacity}
      shapeFilled={shapeFilled}
      mirrorMode={mirrorMode}
      showGrid={showGrid}
      committedStrokes={committedStrokes}
      remoteActiveStrokes={remoteActiveStrokes}
      measureNonce={measureNonce}
      onCommitStroke={handleCommitStroke}
      onStrokeStartEmit={handleStrokeStartEmit}
      onStrokeMoveEmit={handleStrokeMoveEmit}
      onStrokeEndEmit={handleStrokeEndEmit}
      onDrawingLockChange={handleDrawingLockChange}
    />
  );

  const renderQuickColorStrip = () => (
    <View style={styles.quickColorStrip}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.quickColorScroll}
        keyboardShouldPersistTaps="always"
      >
        {QUICK_COLORS.map((hex) => {
          const active = brushColor.toUpperCase() === hex.toUpperCase() && tool !== 'eraser';
          return (
            <Pressable
              key={hex}
              style={[
                styles.quickSwatch,
                { backgroundColor: hex },
                active && styles.quickSwatchActive,
              ]}
              onPress={() => {
                triggerHaptic('light');
                selectColor(hex);
              }}
              accessibilityLabel={`Select color ${hex}`}
            />
          );
        })}
        <Pressable
          style={[
            styles.quickEraserPill,
            tool === 'eraser' && styles.quickEraserPillActive,
          ]}
          onPress={() => {
            triggerHaptic('light');
            setTool((cur) => (cur === 'eraser' ? 'pencil' : 'eraser'));
          }}
          accessibilityLabel="Toggle Eraser"
        >
          <Ionicons
            name="backspace-outline"
            size={15}
            color={tool === 'eraser' ? '#101014' : colors.text}
          />
          <Text
            style={[
              styles.quickEraserText,
              tool === 'eraser' && { color: '#101014' },
            ]}
          >
            Eraser
          </Text>
        </Pressable>
      </ScrollView>
    </View>
  );

  const renderStudioDock = () => {
    const previewSize = Math.max(6, Math.min(34, brushSize * 0.78));
    const undoDisabled = committedStrokes.length === 0;
    const redoDisabled = redoCount === 0;

    return (
      <ArcadeCard style={styles.dockCard}>
        {/* Quick Action Bar */}
        <View style={styles.quickBar}>
          <Pressable
            style={[
              styles.quickColorBtn,
              dockTab === 'colors' && styles.quickBtnActive,
            ]}
            onPress={() => {
              triggerHaptic('light');
              setDockTab('colors');
            }}
          >
            <View
              style={[
                styles.quickColorDot,
                { backgroundColor: tool === 'eraser' ? '#FFFFFF' : brushColor },
              ]}
            />
          </Pressable>

          <Pressable
            style={[
              styles.quickSizeBtn,
              dockTab === 'brush' && styles.quickBtnActive,
            ]}
            onPress={() => {
              triggerHaptic('light');
              setDockTab('brush');
            }}
          >
            <View
              style={{
                width: Math.max(6, Math.min(15, brushSize * 0.36)),
                height: Math.max(6, Math.min(15, brushSize * 0.36)),
                borderRadius: 99,
                backgroundColor: colors.text,
              }}
            />
            <Text style={styles.quickSizeText}>{brushSize}</Text>
          </Pressable>

          <Pressable
            style={[styles.quickIconBtn, mirrorMode && styles.quickPurpleActive]}
            onPress={() => {
              triggerHaptic('light');
              setMirrorMode((v) => !v);
            }}
            accessibilityLabel="Toggle Mirror Symmetry"
          >
            <Ionicons
              name="swap-horizontal"
              size={18}
              color={mirrorMode ? '#FFFFFF' : colors.textSecondary}
            />
          </Pressable>

          <Pressable
            style={[styles.quickIconBtn, showGrid && styles.quickLimeActive]}
            onPress={() => {
              triggerHaptic('light');
              setShowGrid((v) => !v);
            }}
            accessibilityLabel="Toggle Grid"
          >
            <Ionicons
              name="grid-outline"
              size={17}
              color={showGrid ? '#101014' : colors.textSecondary}
            />
          </Pressable>

          <View style={styles.quickDivider} />

          <Pressable
            style={[styles.quickIconBtn, undoDisabled && styles.quickIconDisabled]}
            disabled={undoDisabled}
            onPress={handleUndo}
            accessibilityLabel="Undo"
          >
            <Ionicons name="arrow-undo" size={18} color={colors.text} />
          </Pressable>
          <Pressable
            style={[styles.quickIconBtn, redoDisabled && styles.quickIconDisabled]}
            disabled={redoDisabled}
            onPress={handleRedo}
            accessibilityLabel="Redo"
          >
            <Ionicons name="arrow-redo" size={18} color={colors.text} />
          </Pressable>
          <Pressable
            style={[
              styles.quickIconBtn,
              styles.clearIconBtn,
              committedStrokes.length === 0 && styles.quickIconDisabled,
            ]}
            disabled={committedStrokes.length === 0}
            onPress={handleClear}
            accessibilityLabel="Clear Canvas"
          >
            <Ionicons name="trash-outline" size={18} color={colors.error} />
          </Pressable>
        </View>

        {/* Organized Dock Tabs */}
        <View style={styles.dockTabs}>
          {(
            [
              { key: 'draw', label: 'Draw', icon: 'pencil' },
              { key: 'shapes', label: 'Shapes', icon: 'shapes-outline' },
              { key: 'colors', label: 'Colors', icon: 'color-palette-outline' },
              { key: 'brush', label: 'Brush', icon: 'options-outline' },
            ] as const
          ).map((t) => {
            const active = dockTab === t.key;
            return (
              <Pressable
                key={t.key}
                style={[styles.dockTab, active && styles.dockTabActive]}
                onPress={() => {
                  triggerHaptic('light');
                  setDockTab(t.key);
                }}
              >
                <Ionicons
                  name={t.icon}
                  size={14}
                  color={active ? '#101014' : colors.textSecondary}
                />
                <Text
                  style={[
                    styles.dockTabText,
                    active && styles.dockTabTextActive,
                  ]}
                >
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Active Dock Panel */}
        {dockTab === 'draw' && (
          <View style={styles.toolGrid}>
            {DRAW_TOOL_LIST.map((t) => {
              const active = tool === t.id;
              return (
                <Pressable
                  key={t.id}
                  style={[styles.toolCard, active && styles.toolCardActive]}
                  onPress={() => {
                    triggerHaptic('light');
                    setTool(t.id);
                  }}
                >
                  <Ionicons
                    name={t.icon}
                    size={18}
                    color={active ? '#101014' : colors.text}
                  />
                  <Text style={[styles.toolCardText, active && { color: '#101014' }]}>
                    {t.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}

        {dockTab === 'shapes' && (
          <View style={{ gap: 8 }}>
            <View style={styles.toolGrid}>
              {SHAPE_TOOL_LIST.map((t) => {
                const active = tool === t.id;
                return (
                  <Pressable
                    key={t.id}
                    style={[styles.toolCard, active && styles.shapeCardActive]}
                    onPress={() => {
                      triggerHaptic('light');
                      setTool(t.id);
                    }}
                  >
                    <Ionicons
                      name={t.icon}
                      size={18}
                      color={active ? '#FFFFFF' : colors.text}
                    />
                    <Text style={[styles.toolCardText, active && { color: '#FFFFFF' }]}>
                      {t.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {DOODL_FILLABLE_SHAPES.has(tool) && (
              <View style={styles.fillToggleRow}>
                <Pressable
                  style={[styles.fillOption, !shapeFilled && styles.fillOptionActive]}
                  onPress={() => setShapeFilled(false)}
                >
                  <Text
                    style={[
                      styles.fillOptionText,
                      !shapeFilled && { color: '#101014' },
                    ]}
                  >
                    □ Outline
                  </Text>
                </Pressable>
                <Pressable
                  style={[styles.fillOption, shapeFilled && styles.fillOptionActive]}
                  onPress={() => setShapeFilled(true)}
                >
                  <Text
                    style={[
                      styles.fillOptionText,
                      shapeFilled && { color: '#101014' },
                    ]}
                  >
                    ■ Filled
                  </Text>
                </Pressable>
              </View>
            )}
          </View>
        )}

        {dockTab === 'colors' && (
          <View style={{ gap: 9 }}>
            <View style={styles.recentRow}>
              <Text style={styles.panelSubLabel}>RECENT</Text>
              <View style={styles.recentDots}>
                {recentColors.map((hex) => {
                  const active = brushColor.toUpperCase() === hex.toUpperCase() && tool !== 'eraser';
                  return (
                    <Pressable
                      key={hex}
                      style={[
                        styles.recentDot,
                        { backgroundColor: hex },
                        active && styles.colorDotActive,
                      ]}
                      onPress={() => selectColor(hex)}
                    />
                  );
                })}
              </View>
            </View>

            <View style={styles.paletteGrid}>
              {DOODL_PALETTE.map((sw) => {
                const active =
                  brushColor.toUpperCase() === sw.hex.toUpperCase() && tool !== 'eraser';
                return (
                  <Pressable
                    key={sw.hex}
                    style={[
                      styles.paletteDot,
                      { backgroundColor: sw.hex },
                      active && styles.colorDotActive,
                    ]}
                    onPress={() => selectColor(sw.hex)}
                  />
                );
              })}
            </View>
          </View>
        )}

        {dockTab === 'brush' && (
          <View style={{ gap: 9 }}>
            <View style={styles.brushTopRow}>
              <View style={styles.brushPreviewBox}>
                <View
                  style={{
                    width: previewSize,
                    height: previewSize,
                    borderRadius: 99,
                    backgroundColor: tool === 'eraser' ? '#E2E8F0' : brushColor,
                    opacity: tool === 'eraser' ? 1 : tool === 'marker' ? opacity * 0.5 : opacity,
                    borderWidth: tool === 'eraser' ? 1.5 : 0,
                    borderColor: '#0F172A',
                  }}
                />
              </View>

              <View style={{ flex: 1, gap: 6 }}>
                <View style={styles.brushFineRow}>
                  <Text style={styles.panelSubLabel}>SIZE: {brushSize}px</Text>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    <Pressable
                      style={styles.stepBtn}
                      onPress={() => setBrushSize((s) => Math.max(2, s - 2))}
                    >
                      <Text style={styles.stepBtnText}>−</Text>
                    </Pressable>
                    <Pressable
                      style={styles.stepBtn}
                      onPress={() => setBrushSize((s) => Math.min(44, s + 2))}
                    >
                      <Text style={styles.stepBtnText}>+</Text>
                    </Pressable>
                  </View>
                </View>

                <View style={styles.presetRow}>
                  {BRUSH_PRESETS.map((sz) => (
                    <Pressable
                      key={sz}
                      style={[
                        styles.presetPill,
                        brushSize === sz && styles.presetPillActive,
                      ]}
                      onPress={() => setBrushSize(sz)}
                    >
                      <Text
                        style={[
                          styles.presetPillText,
                          brushSize === sz && { color: '#101014' },
                        ]}
                      >
                        {sz}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            </View>

            <View style={styles.presetRow}>
              <Text style={[styles.panelSubLabel, { alignSelf: 'center', marginRight: 4 }]}>
                OPACITY
              </Text>
              {OPACITY_PRESETS.map((op) => (
                <Pressable
                  key={op.l}
                  style={[
                    styles.presetPill,
                    opacity === op.v && styles.opacityPillActive,
                  ]}
                  onPress={() => setOpacity(op.v)}
                >
                  <Text
                    style={[
                      styles.presetPillText,
                      opacity === op.v && { color: '#FFFFFF' },
                    ]}
                  >
                    {op.l}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}
      </ArcadeCard>
    );
  };

  const renderPinnedGuessDock = () => (
    <View
      style={[
        styles.guessDock,
        Platform.OS === 'android' && keyboardHeight > 0
          ? { marginBottom: keyboardHeight }
          : null,
      ]}
    >
      {feedback && (
        <View
          style={[
            styles.feedbackPill,
            feedback.status === 'correct' && styles.feedbackCorrect,
            feedback.status === 'blocked' && styles.feedbackBlocked,
            feedback.status === 'miss' && styles.feedbackMiss,
          ]}
        >
          <Text
            style={[
              styles.feedbackText,
              feedback.status === 'correct' && { color: colors.lime },
              feedback.status === 'blocked' && { color: colors.error },
              feedback.status === 'miss' && { color: colors.textSecondary },
            ]}
          >
            {feedback.message}
          </Text>
        </View>
      )}

      {hasGuessed ? (
        <Text style={styles.guessedBanner}>
          🎉 You nailed it! Keep quiet so others don&apos;t get spoiled!
        </Text>
      ) : (
        <View style={styles.guessRow}>
          <TextInput
            ref={guessInputRef}
            value={guessText}
            onChangeText={setGuessText}
            onSubmitEditing={() => submitGuess(false)}
            onFocus={() => setIsGuessFocused(true)}
            onBlur={() => setIsGuessFocused(false)}
            blurOnSubmit={false}
            returnKeyType="send"
            placeholder="Type your guess…"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={64}
            style={[
              styles.guessInput,
              isGuessFocused && styles.guessInputFocused,
            ]}
          />
          <ArcadeButton
            label="Guess"
            size="sm"
            onPress={() => submitGuess(false)}
          />
        </View>
      )}
    </View>
  );

  return (
    <>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 92 : 0}
      >
        <ScrollView
          ref={scrollRef}
          style={{ flex: 1 }}
          contentContainerStyle={{ flexGrow: 1 }}
          keyboardShouldPersistTaps="always"
          onScrollEndDrag={() => setMeasureNonce((n) => n + 1)}
          onMomentumScrollEnd={() => setMeasureNonce((n) => n + 1)}
        >
          {header}
          <View
            style={[
              styles.container,
              { width: '100%' },
              showGuessDock && { paddingBottom: 14 },
            ]}
          >
            <View style={styles.topRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.roundLabel}>
                  Round {state.round}/{state.totalRounds} • Artist:{' '}
                  {state.currentDrawerName ?? '...'}
                </Text>
                <Text style={styles.wordDisplay}>
                  {isDrawer && priv?.secretWord
                    ? `DRAW: ${priv.secretWord.toUpperCase()}`
                    : state.revealedWord
                      ? `ANSWER: ${state.revealedWord.toUpperCase()}`
                      : spacedHint}
                </Text>
              </View>

              <Pressable
                style={styles.bigCanvasBtn}
                onPress={() => {
                  triggerHaptic('light');
                  setFullscreen(true);
                }}
                accessibilityLabel="Open Big Canvas Fullscreen"
              >
                <Ionicons name="expand" size={15} color="#FFFFFF" />
                <Text style={styles.bigCanvasText}>Big Canvas</Text>
              </Pressable>
            </View>

            <CountdownTimer
              endsAt={state.endsAt}
              totalSeconds={
                state.phase === 'WORD_SELECTION'
                  ? allowCustomWord
                    ? 30
                    : 15
                  : state.phase === 'ROUND_END'
                    ? 5
                    : room.settings.doodlSettings?.drawTime || 80
              }
            />

            {/* Word Selection */}
            {state.phase === 'WORD_SELECTION' && (
              <ArcadeCard accentBorder={colors.orange} style={{ width: '100%', gap: 11 }}>
                {isDrawer ? (
                  <>
                    <Text style={styles.wordSelectTitle}>
                      🎨 Choose Your Secret Word:
                    </Text>
                    {priv?.wordOptions && priv.wordOptions.length > 0 ? (
                      <View style={styles.wordBtnsRow}>
                        {priv.wordOptions.map((w) => (
                          <ArcadeButton
                            key={w}
                            label={w}
                            size="sm"
                            onPress={() => selectWord(w)}
                          />
                        ))}
                      </View>
                    ) : (
                      <Text style={styles.waitingText}>Loading word options…</Text>
                    )}

                    {allowCustomWord && (
                      <View style={styles.guessRow}>
                        <TextInput
                          value={customWordInput}
                          onChangeText={setCustomWordInput}
                          onSubmitEditing={() => selectWord(customWordInput)}
                          returnKeyType="done"
                          placeholder="Or type your own secret word…"
                          placeholderTextColor={colors.textMuted}
                          maxLength={32}
                          style={styles.guessInput}
                        />
                        <ArcadeButton
                          label="Use"
                          variant="purple"
                          size="sm"
                          disabled={customWordInput.trim().length < 2}
                          onPress={() => selectWord(customWordInput)}
                        />
                      </View>
                    )}
                  </>
                ) : (
                  <Text style={styles.waitingText}>
                    🎨 {state.currentDrawerName ?? 'Artist'} is picking a secret word…
                  </Text>
                )}
              </ArcadeCard>
            )}

            {/* Round End Banner */}
            {state.phase === 'ROUND_END' && state.revealedWord && (
              <ArcadeCard accentBorder={colors.lime} style={{ width: '100%', gap: 4 }}>
                <Text style={styles.guessedBanner}>
                  🎯 The word was: {state.revealedWord.toUpperCase()}
                </Text>
              </ArcadeCard>
            )}

            {!fullscreen && renderCanvas()}

            {canDraw && !fullscreen && (
              <>
                {renderQuickColorStrip()}
                {renderStudioDock()}
              </>
            )}

            {((isDrawer && state.phase === 'DRAWING') ||
              (isHost &&
                (state.phase === 'DRAWING' || state.phase === 'WORD_SELECTION'))) && (
              <ArcadeButton
                label={
                  state.phase === 'WORD_SELECTION'
                    ? 'Host: Skip AFK Artist'
                    : isDrawer
                      ? 'End My Turn Early'
                      : 'Host: Skip AFK Artist'
                }
                variant="ghost"
                size="sm"
                onPress={() => socket.emit('game:action', { action: 'skip-drawer' })}
              />
            )}
          </View>
        </ScrollView>

        {/* Pinned Bottom Guess Dock (always focused & above keyboard) */}
        {showGuessDock && renderPinnedGuessDock()}
      </KeyboardAvoidingView>

      {/* Fullscreen Studio Modal */}
      <Modal
        visible={fullscreen}
        animationType="slide"
        onRequestClose={() => setFullscreen(false)}
      >
        <SafeAreaView style={styles.fsScreen} edges={['top', 'bottom']}>
          <KeyboardAvoidingView
            style={{ flex: 1, justifyContent: 'space-between', gap: 6 }}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <View style={styles.fsHeader}>
              <Text style={[styles.wordDisplay, { flex: 1 }]} numberOfLines={1}>
                {isDrawer && priv?.secretWord
                  ? priv.secretWord.toUpperCase()
                  : spacedHint}
              </Text>
              {canDraw && (
                <Pressable
                  style={styles.fsToolsToggle}
                  onPress={() => {
                    triggerHaptic('light');
                    setFsToolsOpen((v) => !v);
                  }}
                >
                  <Ionicons
                    name={fsToolsOpen ? 'chevron-down' : 'color-palette-outline'}
                    size={15}
                    color={colors.lime}
                  />
                  <Text style={styles.fsToolsToggleText}>
                    {fsToolsOpen ? 'Hide Tools' : 'Show Tools'}
                  </Text>
                </Pressable>
              )}
              <ArcadeButton
                label="Exit"
                variant="secondary"
                size="sm"
                onPress={() => setFullscreen(false)}
              />
            </View>

            <View style={{ alignItems: 'center', flex: 1, justifyContent: 'center' }}>
              {fullscreen && renderCanvas()}
            </View>

            {canDraw ? (
              <View style={{ paddingHorizontal: 8, gap: 6 }}>
                {renderQuickColorStrip()}
                {fsToolsOpen && renderStudioDock()}
              </View>
            ) : (
              showGuessDock && (
                <View
                  style={[
                    styles.guessDock,
                    Platform.OS === 'android' && keyboardHeight > 0
                      ? { marginBottom: keyboardHeight }
                      : null,
                  ]}
                >
                  {feedback && (
                    <View
                      style={[
                        styles.feedbackPill,
                        feedback.status === 'correct' && styles.feedbackCorrect,
                        feedback.status === 'blocked' && styles.feedbackBlocked,
                        feedback.status === 'miss' && styles.feedbackMiss,
                      ]}
                    >
                      <Text
                        style={[
                          styles.feedbackText,
                          feedback.status === 'correct' && { color: colors.lime },
                          feedback.status === 'blocked' && { color: colors.error },
                          feedback.status === 'miss' && { color: colors.textSecondary },
                        ]}
                      >
                        {feedback.message}
                      </Text>
                    </View>
                  )}
                  {hasGuessed ? (
                    <Text style={styles.guessedBanner}>
                      🎉 You nailed it! Keep quiet so others don&apos;t get spoiled!
                    </Text>
                  ) : (
                    <View style={styles.guessRow}>
                      <TextInput
                        ref={fsGuessInputRef}
                        value={guessText}
                        onChangeText={setGuessText}
                        onSubmitEditing={() => submitGuess(true)}
                        blurOnSubmit={false}
                        returnKeyType="send"
                        placeholder="Type your guess…"
                        placeholderTextColor={colors.textMuted}
                        autoCapitalize="none"
                        autoCorrect={false}
                        maxLength={64}
                        style={[styles.guessInput, styles.guessInputFocused]}
                      />
                      <ArcadeButton
                        label="Guess"
                        size="sm"
                        onPress={() => submitGuess(true)}
                      />
                    </View>
                  )}
                </View>
              )
            )}
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: 4, paddingTop: 10, gap: 8, alignItems: 'center', paddingBottom: 28 },
  topRow: {
    width: '100%',
    paddingHorizontal: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  roundLabel: { color: colors.textSecondary, fontSize: 12, fontWeight: '800' },
  wordDisplay: {
    color: colors.lime,
    fontSize: 16.5,
    fontWeight: '900',
    letterSpacing: 1.4,
    marginTop: 2,
    flexShrink: 1,
  },
  bigCanvasBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: colors.purple,
    borderWidth: 1,
    borderColor: '#B89AFF',
  },
  bigCanvasText: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  wordSelectTitle: { color: colors.text, fontSize: 15.5, fontWeight: '900' },
  wordBtnsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  waitingText: { color: colors.textSecondary, fontSize: 13 },
  // 1-Tap Quick Color & Eraser Strip
  quickColorStrip: {
    width: '100%',
    paddingHorizontal: 4,
  },
  quickColorScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 2,
    paddingVertical: 2,
  },
  quickSwatch: {
    width: 30,
    height: 30,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.32)',
  },
  quickSwatchActive: {
    borderColor: colors.lime,
    borderWidth: 3,
    transform: [{ scale: 1.08 }],
  },
  quickEraserPill: {
    height: 30,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    borderRadius: 9,
    backgroundColor: '#22212A',
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  quickEraserPillActive: {
    backgroundColor: colors.lime,
    borderColor: colors.lime,
  },
  quickEraserText: { color: colors.text, fontSize: 11.5, fontWeight: '800' },
  // Modern Studio Dock
  dockCard: { width: '100%', padding: 10, gap: 9 },
  quickBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  quickColorBtn: {
    width: 40,
    height: 40,
    borderRadius: 11,
    backgroundColor: '#22212A',
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickColorDot: {
    width: 22,
    height: 22,
    borderRadius: 99,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.55)',
  },
  quickSizeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 40,
    paddingHorizontal: 10,
    borderRadius: 11,
    backgroundColor: '#22212A',
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  quickSizeText: { color: colors.text, fontSize: 11.5, fontWeight: '900' },
  quickBtnActive: {
    borderColor: colors.orange,
    backgroundColor: 'rgba(255,101,72,0.14)',
  },
  quickIconBtn: {
    flex: 1,
    height: 40,
    borderRadius: 11,
    backgroundColor: '#22212A',
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickIconDisabled: {
    opacity: 0.35,
  },
  quickPurpleActive: {
    backgroundColor: colors.purple,
    borderColor: colors.purple,
  },
  quickLimeActive: {
    backgroundColor: colors.lime,
    borderColor: colors.lime,
  },
  clearIconBtn: {
    backgroundColor: 'rgba(255,98,106,0.12)',
    borderColor: 'rgba(255,98,106,0.4)',
  },
  quickDivider: { width: 1, height: 26, backgroundColor: colors.border },
  dockTabs: {
    flexDirection: 'row',
    gap: 5,
    backgroundColor: '#131318',
    padding: 3.5,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: colors.border,
  },
  dockTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 8,
    borderRadius: 8,
  },
  dockTabActive: { backgroundColor: colors.orange },
  dockTabText: { color: colors.textSecondary, fontSize: 11, fontWeight: '800' },
  dockTabTextActive: { color: '#101014', fontWeight: '900' },
  toolGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  toolCard: {
    flexGrow: 1,
    minWidth: '18%',
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 10,
    backgroundColor: '#22212A',
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    gap: 3,
  },
  toolCardActive: {
    backgroundColor: colors.orange,
    borderColor: '#FF8A73',
  },
  shapeCardActive: {
    backgroundColor: colors.purple,
    borderColor: '#B89AFF',
  },
  toolCardText: { color: colors.text, fontSize: 10.5, fontWeight: '800' },
  fillToggleRow: { flexDirection: 'row', gap: 6 },
  fillOption: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    backgroundColor: '#22212A',
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
  },
  fillOptionActive: { backgroundColor: colors.lime, borderColor: colors.lime },
  fillOptionText: { color: colors.text, fontSize: 11.5, fontWeight: '900' },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  recentDots: { flexDirection: 'row', gap: 7 },
  recentDot: {
    width: 26,
    height: 26,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  paletteGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    justifyContent: 'space-between',
  },
  paletteDot: {
    width: 32,
    height: 32,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  colorDotActive: {
    borderColor: colors.lime,
    borderWidth: 3,
    transform: [{ scale: 1.1 }],
  },
  panelSubLabel: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.9,
  },
  brushTopRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brushPreviewBox: {
    width: 50,
    height: 50,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  brushFineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stepBtn: {
    width: 32,
    height: 28,
    borderRadius: 7,
    backgroundColor: '#22212A',
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnText: { color: colors.text, fontSize: 16, fontWeight: '900', lineHeight: 18 },
  presetRow: { flexDirection: 'row', gap: 5, flexWrap: 'wrap' },
  presetPill: {
    flex: 1,
    minWidth: 34,
    paddingVertical: 7.5,
    borderRadius: 8,
    backgroundColor: '#22212A',
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  presetPillActive: { backgroundColor: colors.orange, borderColor: colors.orange },
  opacityPillActive: { backgroundColor: colors.purple, borderColor: colors.purple },
  presetPillText: { color: colors.text, fontSize: 11, fontWeight: '800' },
  // Pinned Guess Dock
  guessDock: {
    width: '100%',
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 10,
    backgroundColor: '#15151B',
    borderTopWidth: 1.5,
    borderTopColor: 'rgba(255,255,255,0.1)',
    gap: 7,
  },
  guessRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  guessInput: {
    flex: 1,
    backgroundColor: '#101014',
    color: colors.text,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.14)',
    fontSize: 14,
  },
  guessInputFocused: {
    borderColor: colors.orange,
    backgroundColor: '#19141A',
  },
  guessedBanner: {
    color: colors.lime,
    fontWeight: '900',
    fontSize: 13.5,
    textAlign: 'center',
    paddingVertical: 4,
  },
  feedbackPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    alignSelf: 'center',
    backgroundColor: 'rgba(244,189,104,0.16)',
  },
  feedbackCorrect: { backgroundColor: 'rgba(16,185,129,0.2)' },
  feedbackBlocked: { backgroundColor: 'rgba(255,98,106,0.18)' },
  feedbackMiss: { backgroundColor: '#22212A' },
  feedbackText: { color: colors.warning, fontSize: 12, fontWeight: '800' },
  fsScreen: {
    flex: 1,
    backgroundColor: colors.bg,
    paddingVertical: 6,
  },
  fsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    gap: 8,
  },
  fsToolsToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: '#22212A',
    borderWidth: 1,
    borderColor: 'rgba(197,243,106,0.45)',
  },
  fsToolsToggleText: { color: colors.lime, fontSize: 11.5, fontWeight: '800' },
});
