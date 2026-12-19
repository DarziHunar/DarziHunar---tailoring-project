import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { useReducedMotion } from 'react-native-reanimated';
import * as Store from 'expo-secure-store';
import { requireOptionalNativeModule } from 'expo';
import { Alert } from '../utils/appAlert';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { streamChat, type AssistantMessage } from '../services/aiService';
import { C } from '../theme/colors';

type Props = { visible: boolean; onClose: () => void };
type SheetMode = 'compact' | 'expanded';
type MarkdownBlock =
  | { type: 'heading'; level: number; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'quote'; text: string }
  | { type: 'code'; text: string }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'divider' };

const QUICK_PROMPTS = [
  'How do I take accurate measurements?',
  'Suggest a shirt design and collar.',
  'How do I choose a garment and fit?',
  'What does my payment status mean?',
  'How do I download my invoice?',
  'Where can I apply a coupon?',
  'How do I find a tailor near me?',
  'How can I save my measurements?',
  'Which garment suits a summer wedding?',
  'Suggest breathable fabrics and simple designs.',
  'Can I cancel and track a refund?',
  'How do I pay for an order?',
  'How do I update my profile photo?',
  'Where can I check my orders?',
];

const INLINE_MARKDOWN = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*]+\*|_[^_]+_|\[[^\]]+\]\([^)]+\))/g;
const HTML_BREAK = /<br\s*\/?\s*>/gi;

function parseTableRow(line: string): string[] | null {
  const value = line.trim();
  if (!value.includes('|')) return null;
  const withoutEdges = value.replace(/^\|/, '').replace(/\|$/, '');
  return withoutEdges.split('|').map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const cells = parseTableRow(line);
  return !!cells?.length && cells.every((cell) => /^:?-{3,}:?$/.test(cell.replace(/\s/g, '')));
}

function isListLine(line: string): boolean {
  return /^\s*(?:[-*+]\s+|\d+[.)]\s+)/.test(line);
}

function isStructuralLine(lines: string[], index: number): boolean {
  const line = lines[index]?.trim() ?? '';
  if (!line) return true;
  if (/^#{1,6}\s+/.test(line) || /^```/.test(line) || /^>\s?/.test(line)) return true;
  if (/^(?:---+|___+|\*\*\*+)$/.test(line) || isListLine(line)) return true;
  return !!(parseTableRow(line) && lines[index + 1] && isTableSeparator(lines[index + 1]));
}

function parseMarkdown(source: string): MarkdownBlock[] {
  // Groq may occasionally return HTML line breaks inside an otherwise valid Markdown table.
  // Keep those breaks inside table cells; outside tables, treat them as ordinary new lines.
  const lines = source
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .split('\n');
  const blocks: MarkdownBlock[] = [];
  let index = 0;

  while (index < lines.length) {
    const current = lines[index].trim();
    if (!current) {
      index += 1;
      continue;
    }

    if (/^```/.test(current)) {
      index += 1;
      const codeLines: string[] = [];
      while (index < lines.length && !/^\s*```/.test(lines[index])) {
        codeLines.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      blocks.push({ type: 'code', text: codeLines.join('\n') });
      continue;
    }

    const headerCells = parseTableRow(current);
    if (headerCells && lines[index + 1] && isTableSeparator(lines[index + 1])) {
      index += 2;
      const rows: string[][] = [];
      while (index < lines.length) {
        const rowLine = lines[index].trim();
        const cells = parseTableRow(rowLine);
        if (!cells || !rowLine) break;
        rows.push(cells.map((cell) => cell.replace(HTML_BREAK, '\n').trim()));
        index += 1;
      }
      blocks.push({ type: 'table', headers: headerCells, rows });
      continue;
    }

    const heading = current.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      blocks.push({ type: 'heading', level: heading[1].length, text: heading[2] });
      index += 1;
      continue;
    }

    if (/^(?:---+|___+|\*\*\*+)$/.test(current)) {
      blocks.push({ type: 'divider' });
      index += 1;
      continue;
    }

    if (/^>\s?/.test(current)) {
      const quoteLines: string[] = [];
      while (index < lines.length && /^\s*>/.test(lines[index])) {
        quoteLines.push(lines[index].replace(/^\s*>\s?/, '').trim());
        index += 1;
      }
      blocks.push({ type: 'quote', text: quoteLines.join(' ') });
      continue;
    }

    if (isListLine(current)) {
      const ordered = /^\s*\d+[.)]\s+/.test(current);
      const items: string[] = [];
      while (index < lines.length && isListLine(lines[index])) {
        items.push(lines[index].replace(/^\s*(?:[-*+]\s+|\d+[.)]\s+)/, '').trim());
        index += 1;
      }
      blocks.push({ type: 'list', ordered, items });
      continue;
    }

    const paragraphLines: string[] = [current];
    index += 1;
    while (index < lines.length && !isStructuralLine(lines, index)) {
      paragraphLines.push(lines[index].trim());
      index += 1;
    }
    blocks.push({
      type: 'paragraph',
      text: paragraphLines.join(' ').replace(HTML_BREAK, '\n').trim(),
    });
  }

  return blocks;
}

function renderInlineMarkdown(text: string, baseColor: string): React.ReactNode[] {
  return text
    .split(INLINE_MARKDOWN)
    .filter(Boolean)
    .map((part, index) => {
      const key = `${index}-${part.slice(0, 12)}`;
      if ((part.startsWith('**') && part.endsWith('**')) || (part.startsWith('__') && part.endsWith('__'))) {
        return (
          <Text key={key} style={{ fontWeight: '900', color: baseColor }}>
            {part.slice(2, -2)}
          </Text>
        );
      }
      if ((part.startsWith('*') && part.endsWith('*')) || (part.startsWith('_') && part.endsWith('_'))) {
        return (
          <Text key={key} style={{ fontStyle: 'italic', color: baseColor }}>
            {part.slice(1, -1)}
          </Text>
        );
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        return (
          <Text
            key={key}
            style={{
              fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
              backgroundColor: '#F0E8E2',
              color: C.wine,
            }}
          >
            {part.slice(1, -1)}
          </Text>
        );
      }
      if (part.startsWith('[')) {
        const linkLabel = part.match(/^\[([^\]]+)\]\([^)]+\)$/)?.[1];
        if (linkLabel)
          return (
            <Text key={key} style={{ color: C.wine, textDecorationLine: 'underline', fontWeight: '700' }}>
              {linkLabel}
            </Text>
          );
      }
      return (
        <Text key={key} style={{ color: baseColor }}>
          {part.replace(HTML_BREAK, '\n')}
        </Text>
      );
    });
}

function MarkdownContent({ content }: { content: string }) {
  const blocks = parseMarkdown(content);

  return (
    <View style={{ gap: 9, width: '100%' }}>
      {blocks.map((block, blockIndex) => {
        const key = `block-${blockIndex}`;
        if (block.type === 'heading') {
          const size = block.level === 1 ? 17 : block.level === 2 ? 15 : 13;
          return (
            <Text
              key={key}
              selectable
              style={{
                color: C.wine,
                fontSize: size,
                lineHeight: size + 6,
                fontWeight: '900',
                marginTop: block.level === 1 ? 3 : 1,
              }}
            >
              {renderInlineMarkdown(block.text, C.wine)}
            </Text>
          );
        }

        if (block.type === 'paragraph') {
          return (
            <Text key={key} selectable style={{ color: C.text, fontSize: 13, lineHeight: 20 }}>
              {renderInlineMarkdown(block.text, C.text)}
            </Text>
          );
        }

        if (block.type === 'list') {
          return (
            <View key={key} style={{ gap: 6, paddingLeft: 2 }}>
              {block.items.map((item, itemIndex) => (
                <View key={`${key}-${itemIndex}`} style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
                  <Text style={{ width: 20, color: C.wine, fontSize: 13, lineHeight: 20, fontWeight: '900' }}>
                    {block.ordered ? `${itemIndex + 1}.` : '•'}
                  </Text>
                  <Text selectable style={{ flex: 1, color: C.text, fontSize: 13, lineHeight: 20 }}>
                    {renderInlineMarkdown(item, C.text)}
                  </Text>
                </View>
              ))}
            </View>
          );
        }

        if (block.type === 'quote') {
          return (
            <View
              key={key}
              style={{
                borderLeftWidth: 3,
                borderLeftColor: C.wine,
                backgroundColor: '#F0E8E2',
                paddingHorizontal: 10,
                paddingVertical: 8,
                borderRadius: 8,
              }}
            >
              <Text selectable style={{ color: C.text, fontSize: 12, lineHeight: 19, fontStyle: 'italic' }}>
                {renderInlineMarkdown(block.text, C.text)}
              </Text>
            </View>
          );
        }

        if (block.type === 'code') {
          return (
            <ScrollView
              key={key}
              horizontal
              nestedScrollEnabled
              style={{ backgroundColor: '#2D2528', borderRadius: 10 }}
              contentContainerStyle={{ padding: 11 }}
            >
              <Text
                selectable
                style={{
                  color: '#FFF7EF',
                  fontSize: 11,
                  lineHeight: 18,
                  fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
                }}
              >
                {block.text}
              </Text>
            </ScrollView>
          );
        }

        if (block.type === 'divider') {
          return <View key={key} style={{ height: 1, backgroundColor: C.border, marginVertical: 2 }} />;
        }

        const columnWidth = block.headers.length >= 4 ? 150 : 165;
        const tableWidth = Math.max(block.headers.length * columnWidth, 260);
        const renderCell = (cell: string, rowIndex: number, cellIndex: number, isHeader: boolean) => (
          <View
            key={`cell-${rowIndex}-${cellIndex}`}
            style={{
              width: columnWidth,
              minHeight: 42,
              justifyContent: 'center',
              paddingHorizontal: 9,
              paddingVertical: 8,
              borderRightWidth: cellIndex === block.headers.length - 1 ? 0 : 1,
              borderRightColor: C.border,
            }}
          >
            <Text
              selectable
              style={{
                color: isHeader ? '#FFFFFF' : C.text,
                fontSize: 10.5,
                lineHeight: 16,
                fontWeight: isHeader ? '900' : '400',
              }}
            >
              {renderInlineMarkdown(cell, isHeader ? '#FFFFFF' : C.text)}
            </Text>
          </View>
        );

        return (
          <View
            key={key}
            style={{ borderWidth: 1, borderColor: C.border, borderRadius: 10, overflow: 'hidden' }}
          >
            <ScrollView
              horizontal
              nestedScrollEnabled
              showsHorizontalScrollIndicator
              style={{ maxWidth: '100%' }}
            >
              <View style={{ width: tableWidth }}>
                <View style={{ flexDirection: 'row', backgroundColor: C.wine }}>
                  {block.headers.map((header, cellIndex) => renderCell(header, -1, cellIndex, true))}
                </View>
                {block.rows.map((row, rowIndex) => (
                  <View
                    key={`${key}-row-${rowIndex}`}
                    style={{
                      flexDirection: 'row',
                      backgroundColor: rowIndex % 2 === 0 ? C.card : '#F7F0EA',
                      borderTopWidth: 1,
                      borderTopColor: C.border,
                    }}
                  >
                    {block.headers.map((_, cellIndex) =>
                      renderCell(row[cellIndex] ?? '', rowIndex, cellIndex, false),
                    )}
                  </View>
                ))}
              </View>
            </ScrollView>
          </View>
        );
      })}
    </View>
  );
}

export function Ask({ floating = false }: { floating?: boolean }) {
  const [open, set] = useState(false);
  const safe = useSafeAreaInsets();
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Open DarziHunar AI"
        onPress={() => set(true)}
        style={({ pressed }) => [
          {
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: C.wine,
            flexDirection: 'row',
            gap: 7,
            borderRadius: 26,
            minWidth: 42,
            minHeight: 42,
            opacity: pressed ? 0.75 : 1,
          },
          floating && {
            position: 'absolute',
            bottom: 84 + safe.bottom,
            right: 18,
            paddingHorizontal: 17,
            height: 48,
            elevation: 5,
          },
        ]}
      >
        <Icon name="creation" size={20} color="#F8D7B6" />
        {floating && <Text style={{ color: 'white', fontWeight: '700' }}>Ask Darzi</Text>}
      </Pressable>
      <ChatAssistant visible={open} onClose={() => set(false)} />
    </>
  );
}
export default function ChatAssistant(props: Props) {
  const { user } = useAuth();
  return user ? <Conversation key={user.id} {...props} historyKey={'dh.chat.' + user.id} /> : null;
}
function Conversation({ visible, onClose, historyKey }: Props & { historyKey: string }) {
  const [failed, fail] = useState('');
  const [ready, loaded] = useState(Platform.OS === 'web');
  const [warning, warn] = useState('');
  const [copied, copy] = useState(-1);
  const { accessToken, user } = useAuth();
  const motion = useReducedMotion();
  const follow = useRef(true),
    request = useRef<AbortController | null>(null);
  const [jump, jumpSet] = useState(false);
  const [partial, display] = useState('');
  const [problem, describe] = useState('');
  const prompts =
    user?.role === 'ADMIN'
      ? [
          'How do I verify a tailor?',
          'How do I review a refund?',
          'How do I moderate reviews?',
          'How can I send an announcement?',
        ]
      : user?.role === 'TAILOR'
        ? [
            'How do I quote an order?',
            'How can customers discover my shop?',
            'How do I check a design reference?',
            'What do I do when a garment is ready?',
          ]
        : QUICK_PROMPTS;
  useEffect(() => () => request.current?.abort(), []);
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [dragY] = useState(() => new Animated.Value(0));
  const [confirmClear, confirm] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [sheetMode, setSheetMode] = useState<SheetMode>('expanded');
  const [messages, setMessages] = useState<AssistantMessage[]>([
    {
      role: 'assistant',
      content:
        user?.role === 'ADMIN'
          ? 'Which part of the marketplace are you managing?'
          : user?.role === 'TAILOR'
            ? 'Need help with a quote, a design or your shop?'
            : 'What are you making? Tell me the occasion, style or fabric you have in mind.',
    },
  ]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    let active = true;
    void Store.getItemAsync(historyKey)
      .then((raw) => {
        if (!active || !raw) return;
        const history = JSON.parse(raw);
        if (
          Array.isArray(history) &&
          history.every((m) => ['assistant', 'user'].includes(m.role) && typeof m.content === 'string')
        )
          setMessages((old) => [old[0], ...history]);
      })
      .catch(() => warn('Could not load previous messages.'))
      .finally(() => {
        if (active) loaded(true);
      });
    return () => {
      active = false;
    };
  }, [historyKey]);
  async function saveHistory(all: AssistantMessage[]) {
    if (Platform.OS === 'web') return;
    const recent = all.slice(1).slice(-10);
    while (recent.length && encodeURIComponent(JSON.stringify(recent)).length > 1900) recent.shift();
    try {
      if (recent.length) await Store.setItemAsync(historyKey, JSON.stringify(recent));
      else await Store.deleteItemAsync(historyKey);
    } catch {
      warn('History could not be saved on this device.');
    }
  }

  const [dragResponder] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponder: (_event, gesture) =>
        Math.abs(gesture.dy) > 8 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
      onPanResponderGrant: () => dragY.stopAnimation(),
      onPanResponderMove: (_event, gesture) => {
        dragY.setValue(Math.max(-150, Math.min(150, gesture.dy)));
      },
      onPanResponderRelease: (_event, gesture) => {
        if (gesture.dy < -45) setSheetMode('expanded');
        if (gesture.dy > 45) setSheetMode('compact');
        if (motion) {
          dragY.setValue(0);
          return;
        }
        Animated.spring(dragY, { toValue: 0, useNativeDriver: true, bounciness: 4 }).start();
      },
      onPanResponderTerminate: () => {
        if (motion) {
          dragY.setValue(0);
          return;
        }
        Animated.spring(dragY, { toValue: 0, useNativeDriver: true }).start();
      },
    }),
  );

  const latest = (animated = false) => {
    follow.current = true;
    jumpSet(false);
    scrollRef.current?.scrollToEnd({ animated: animated && !motion });
  };
  const [more, moreSet] = useState(false);
  const sendQuestion = async (question: string) => {
    const value = question.trim();
    if (!ready || !value || loading || request.current) return;
    latest();
    confirm(false);
    copy(-1);
    describe('');
    fail('');

    if (!accessToken) {
      setMessages((current) => [
        ...current,
        { role: 'user', content: value },
        { role: 'assistant', content: 'Please sign in again to use the assistant.' },
      ]);
      setInput('');
      return;
    }

    const next: AssistantMessage[] = [...messages, { role: 'user', content: value }];
    setMessages(next);
    setInput('');
    setLoading(true);
    const controller = new AbortController();
    request.current = controller;
    const timeout = setTimeout(() => controller.abort(), 40000);
    try {
      const answer = await streamChat(next.slice(1), accessToken, controller.signal, display);
      if (controller.signal.aborted) throw Error();
      const complete: AssistantMessage[] = [...next, { role: 'assistant', content: answer }];
      setMessages(complete);
      await saveHistory(complete);
    } catch (error) {
      setMessages(messages);
      fail(value);
      describe(
        error instanceof Error && error.message === '429'
          ? 'The assistant is busy. Wait a moment before retrying.'
          : error instanceof Error && error.message === '401'
            ? 'Please sign in again.'
            : 'Reply interrupted. Check your connection and try again.',
      );
    } finally {
      clearTimeout(timeout);
      request.current = null;
      display('');
      setLoading(false);
    }
  };
  const [rise] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!visible || motion) return;
    rise.setValue(0);
    const enter = Animated.spring(rise, {
      toValue: 1,
      stiffness: 205,
      damping: 23,
      mass: 0.86,
      useNativeDriver: true,
    });
    enter.start();
    return () => enter.stop();
  }, [visible, motion, rise]);
  const bottomSafePadding = Math.max(insets.bottom, Platform.OS === 'android' ? 14 : 10);
  const panelHeight = sheetMode === 'expanded' ? '90%' : '60%';

  return (
    <Modal
      visible={visible}
      transparent
      animationType={motion ? 'none' : 'fade'}
      onRequestClose={() => {
        confirm(false);
        onClose();
      }}
      statusBarTranslucent={false}
      navigationBarTranslucent={false}
    >
      <KeyboardAvoidingView
        style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#00000066' }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={0}
      >
        <Animated.View
          style={{
            backgroundColor: C.bg,
            borderTopLeftRadius: 22,
            borderTopRightRadius: 22,
            height: panelHeight,
            maxHeight: 760,
            minHeight: 270,
            flexShrink: 1,
            paddingTop: 8,
            paddingHorizontal: 16,
            paddingBottom: bottomSafePadding,
            overflow: 'hidden',
            width: '100%',
            maxWidth: 680,
            alignSelf: 'center',
            transform: [
              { translateY: dragY },
              { translateY: motion ? 0 : rise.interpolate({ inputRange: [0, 1], outputRange: [150, 0] }) },
            ],
          }}
        >
          {/* Drag this handle down to compact the sheet or up to expand it. */}
          <View
            {...dragResponder.panHandlers}
            accessibilityRole="adjustable"
            accessibilityLabel="Drag to resize the DarziHunar AI chat panel"
            style={{ height: 26, alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
          >
            <View style={{ width: 42, height: 5, borderRadius: 5, backgroundColor: '#CDBFC0' }} />
          </View>

          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              paddingBottom: 12,
              borderBottomWidth: 1,
              borderBottomColor: C.border,
              flexShrink: 0,
            }}
          >
            <View
              style={{
                width: 38,
                height: 38,
                borderRadius: 14,
                backgroundColor: C.wine,
                alignItems: 'center',
                justifyContent: 'center',
                marginRight: 10,
              }}
            >
              <Icon name="creation" size={22} color="#F8D7B6" />
            </View>
            <View style={{ flex: 1, paddingRight: 4 }}>
              <Text style={{ color: C.wine, fontSize: 18, fontWeight: '900' }}>DarziHunar AI</Text>
              <Text style={{ color: C.muted, fontSize: 10, marginTop: 3 }}>
                {user?.role === 'ADMIN'
                  ? 'Marketplace support'
                  : user?.role === 'TAILOR'
                    ? 'Workshop assistant'
                    : 'Style & fitting guide'}
              </Text>
            </View>
            <Pressable
              disabled={loading || !ready}
              onPress={() => {
                if (!confirmClear) {
                  confirm(true);
                  return;
                }
                confirm(false);
                setMessages(messages.slice(0, 1));
                fail('');
                copy(-1);
                void saveHistory([]);
              }}
              style={{ padding: 10 }}
            >
              <Text style={{ color: C.wine }}>{confirmClear ? 'Confirm' : 'Clear'}</Text>
            </Pressable>
            <Pressable
              onPress={() => setSheetMode((current) => (current === 'expanded' ? 'compact' : 'expanded'))}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={sheetMode === 'expanded' ? 'Minimize chat' : 'Expand chat'}
              style={{ paddingHorizontal: 9, paddingVertical: 5 }}
            >
              <Text style={{ color: C.wine, fontSize: 20, fontWeight: '800' }}>
                {sheetMode === 'expanded' ? '⌄' : '⌃'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                confirm(false);
                onClose();
              }}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Close assistant"
            >
              <Text style={{ color: C.wine, fontSize: 27 }}>×</Text>
            </Pressable>
          </View>

          {confirmClear && (
            <View
              style={{
                backgroundColor: C.cream,
                padding: 12,
                borderRadius: 12,
                flexDirection: 'row',
                alignItems: 'center',
              }}
            >
              <Text style={{ flex: 1, color: C.text }}>Clear this conversation from this device?</Text>
              <Pressable onPress={() => confirm(false)} style={{ padding: 10 }}>
                <Text style={{ color: C.wine, fontWeight: '700' }}>Keep chat</Text>
              </Pressable>
            </View>
          )}
          <ScrollView
            onLayout={() => {
              if (visible && follow.current) scrollRef.current?.scrollToEnd({ animated: false });
            }}
            ref={scrollRef}
            style={{ flex: 1, minHeight: 0 }}
            contentContainerStyle={{ paddingTop: 12, paddingBottom: 10, gap: 10 }}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
            showsVerticalScrollIndicator={false}
            onScroll={({ nativeEvent: e }) => {
              const close = e.contentSize.height - e.contentOffset.y - e.layoutMeasurement.height < 60;
              follow.current = close;
              jumpSet(!close);
            }}
            scrollEventThrottle={80}
            onContentSizeChange={() => {
              if (follow.current) scrollRef.current?.scrollToEnd({ animated: false });
            }}
          >
            {messages.map((message, index) => (
              <View
                key={index}
                style={{
                  alignSelf: message.role === 'user' ? 'flex-end' : 'flex-start',
                  maxWidth: '92%',
                  borderRadius: 21,
                  borderBottomLeftRadius: message.role === 'assistant' ? 4 : 21,
                  borderBottomRightRadius: message.role === 'user' ? 4 : 21,
                  padding: 15,
                  backgroundColor: message.role === 'user' ? C.wine : 'white',
                  borderWidth: 1,
                  borderColor: message.role === 'user' ? C.wine : C.border,
                }}
              >
                {message.role === 'assistant' ? (
                  <>
                    <MarkdownContent content={message.content} />
                    {index > 0 && (
                      <Pressable
                        style={{ paddingVertical: 9 }}
                        onPress={async () => {
                          try {
                            if (Platform.OS !== 'web' && !requireOptionalNativeModule('ExpoClipboard'))
                              throw Error();
                            if (!(await (await import('expo-clipboard')).setStringAsync(message.content)))
                              throw Error();
                            copy(index);
                          } catch {
                            Alert.alert('Copy unavailable', 'Hold the reply to select and copy text.');
                          }
                        }}
                      >
                        <Text style={{ color: C.wine, fontWeight: '700' }}>
                          {copied === index ? 'Copied ✓' : 'Copy reply'}
                        </Text>
                      </Pressable>
                    )}
                  </>
                ) : (
                  <Text selectable style={{ fontSize: 15, lineHeight: 22, color: 'white' }}>
                    {message.content}
                  </Text>
                )}
              </View>
            ))}
            {loading && (
              <View
                accessibilityLiveRegion="polite"
                style={{ backgroundColor: C.card, borderRadius: 18, padding: 14, marginRight: 12 }}
              >
                {partial ? (
                  <Text style={{ color: C.text, fontSize: 15, lineHeight: 23 }}>{partial}</Text>
                ) : (
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <ActivityIndicator color={C.wine} />
                    <Text style={{ color: C.muted }}>Writing a reply…</Text>
                  </View>
                )}
              </View>
            )}
            {!!failed && (
              <View style={{ padding: 14, backgroundColor: C.cream, borderRadius: 16 }}>
                <Text selectable style={{ fontWeight: '600', color: C.wine }}>
                  {failed}
                </Text>
                <Text style={{ marginVertical: 9, color: C.text }}>{problem}</Text>
                <Pressable onPress={() => void sendQuestion(failed)}>
                  <Text style={{ color: C.wine, fontWeight: '800' }}>Retry question ↗</Text>
                </Pressable>
              </View>
            )}
            {!loading && (
              <View style={{ marginVertical: 8 }}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => moreSet(!more)}
                  style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 12 }}
                >
                  <Text style={{ color: C.muted, fontWeight: '700', fontSize: 12, letterSpacing: 1 }}>
                    SUGGESTIONS
                  </Text>
                  <Text style={{ color: C.wine }}>{more ? 'Show less' : 'View all'}</Text>
                </Pressable>
                {prompts.slice(0, more ? prompts.length : messages.length === 1 ? 4 : 0).map((q, i) => (
                  <Pressable
                    key={q}
                    disabled={!ready}
                    onPress={() => void sendQuestion(q)}
                    style={({ pressed }) => ({
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 10,
                      marginBottom: 7,
                      borderRadius: 15,
                      borderWidth: 1,
                      borderColor: C.border,
                      padding: 13,
                      backgroundColor: pressed ? C.cream : C.card,
                    })}
                  >
                    <Icon
                      name={(['tape-measure', 'hanger', 'palette-outline', 'wallet-outline'] as const)[i % 4]}
                      color={C.gold}
                      size={19}
                    />
                    <Text style={{ color: C.wine, fontWeight: '600', flex: 1 }}>{q}</Text>
                    <Icon name="arrow-top-right" size={16} color={C.wine} />
                  </Pressable>
                ))}
              </View>
            )}
          </ScrollView>
          {jump && (
            <Pressable
              onPress={() => latest(true)}
              style={{ alignSelf: 'center', backgroundColor: C.cream, padding: 8, borderRadius: 20 }}
            >
              <Text style={{ color: C.wine }}>↓ Latest reply</Text>
            </Pressable>
          )}
          {!!warning && <Text style={{ color: C.muted }}>{warning}</Text>}
          <View
            style={{
              flexDirection: 'row',
              backgroundColor: C.card,
              borderColor: C.border,
              borderWidth: 1,
              borderRadius: 24,
              padding: 6,
              alignItems: 'flex-end',
              gap: 6,
            }}
          >
            <TextInput
              value={input}
              onChangeText={setInput}
              accessibilityLabel="Your question"
              multiline
              maxLength={1200}
              placeholder="Ask about fit, styles or orders…"
              placeholderTextColor={C.muted}
              style={{
                flex: 1,
                minHeight: 44,
                maxHeight: 110,
                paddingHorizontal: 11,
                paddingVertical: 11,
                color: C.text,
                fontSize: 15,
              }}
            />
            <Pressable
              disabled={!ready || !input.trim() || loading}
              onPress={() => void sendQuestion(input)}
              accessibilityLabel="Send message"
              style={{
                padding: 11,
                borderRadius: 24,
                backgroundColor: input.trim() && !loading ? C.wine : C.cream,
              }}
            >
              <Icon name="arrow-up" size={22} color={input.trim() && !loading ? 'white' : C.wine} />
            </Pressable>
          </View>
          <Text style={{ color: C.muted, fontSize: 11, textAlign: 'center', marginTop: 6 }}>
            AI guidance only · Never share passwords or payment details
          </Text>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
