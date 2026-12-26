import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, Text as RNText, TextInput, View } from 'react-native';
import { useTranslation } from '../../i18n';
import { colors } from '../../lib/theme';
import { templateEditorStyles as styles } from './templateEditorStyles';
import { Text } from '../AppText';
import { fg } from '@saicommons/drawer';

interface TemplateJsonTextEditorProps {
  jsonText: string;
  onChangeText: (text: string) => void;
}

interface Match {
  start: number;
  end: number;
}

interface Segment {
  text: string;
  highlight: 'match' | 'current' | null;
}

const LINE_HEIGHT = 18;

function findMatches(text: string, query: string): Match[] {
  if (!query) return [];
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(escaped, 'gi');
  const matches: Match[] = [];
  for (const match of text.matchAll(pattern)) {
    if (match[0].length === 0 || match.index === undefined) continue;
    matches.push({ start: match.index, end: match.index + match[0].length });
  }
  return matches;
}

function buildSegments(text: string, matches: Match[], currentIndex: number): Segment[] {
  if (matches.length === 0) return [{ text, highlight: null }];
  const segments: Segment[] = [];
  let last = 0;
  matches.forEach((match, index) => {
    if (match.start > last) {
      segments.push({ text: text.slice(last, match.start), highlight: null });
    }
    segments.push({
      text: text.slice(match.start, match.end),
      highlight: index === currentIndex ? 'current' : 'match',
    });
    last = match.end;
  });
  if (last < text.length) {
    segments.push({ text: text.slice(last), highlight: null });
  }
  return segments;
}

function splitLines(segments: Segment[]): Segment[][] {
  const lines: Segment[][] = [[]];
  for (const segment of segments) {
    const parts = segment.text.split('\n');
    parts.forEach((part, index) => {
      if (index > 0) lines.push([]);
      if (part.length > 0) {
        lines[lines.length - 1].push({ text: part, highlight: segment.highlight });
      }
    });
  }
  return lines;
}

function lineNumberAt(text: string, index: number): number {
  let line = 0;
  for (let i = 0; i < index; i += 1) {
    if (text[i] === '\n') line += 1;
  }
  return line;
}

export function TemplateJsonTextEditor({ jsonText, onChangeText }: TemplateJsonTextEditorProps) {
  const { t } = useTranslation();
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [matchIndex, setMatchIndex] = useState(0);
  const [layerHeight, setLayerHeight] = useState<number | null>(null);
  const scrollRef = useRef<ComponentRef<typeof ScrollView> | null>(null);
  const lineYRef = useRef<Record<number, number>>({});

  const matches = useMemo(() => findMatches(jsonText, findText), [jsonText, findText]);
  const hasMatches = matches.length > 0;
  const currentIndex = hasMatches ? Math.min(matchIndex, matches.length - 1) : -1;
  const lines = useMemo(() => {
    const segments = buildSegments(jsonText, matches, currentIndex);
    return splitLines(segments);
  }, [jsonText, matches, currentIndex]);

  function scrollToLine(line: number) {
    const measured = lineYRef.current[line];
    const y = measured ?? line * LINE_HEIGHT;
    scrollRef.current?.scrollTo({ y: Math.max(0, y - 40), animated: true });
  }

  function scrollToMatch(text: string, match: Match | undefined) {
    if (!match) return;
    scrollToLine(lineNumberAt(text, match.start));
  }

  function handleFindChange(value: string) {
    const nextMatches = findMatches(jsonText, value);
    setFindText(value);
    setMatchIndex(0);
    if (nextMatches.length > 0) scrollToMatch(jsonText, nextMatches[0]);
  }

  function handleNext() {
    if (!hasMatches) return;
    const nextIndex = (currentIndex + 1) % matches.length;
    setMatchIndex(nextIndex);
    scrollToMatch(jsonText, matches[nextIndex]);
  }

  function handlePrevious() {
    if (!hasMatches) return;
    const nextIndex = (currentIndex - 1 + matches.length) % matches.length;
    setMatchIndex(nextIndex);
    scrollToMatch(jsonText, matches[nextIndex]);
  }

  function handleReplace() {
    const match = matches[currentIndex];
    if (!match) return;
    const nextText = jsonText.slice(0, match.start) + replaceText + jsonText.slice(match.end);
    onChangeText(nextText);
    setMatchIndex(currentIndex);
    const nextMatches = findMatches(nextText, findText);
    if (nextMatches.length > 0) {
      scrollToMatch(nextText, nextMatches[Math.min(currentIndex, nextMatches.length - 1)]);
    }
  }

  function handleReplaceAll() {
    if (!hasMatches) return;
    let nextText = '';
    let last = 0;
    for (const match of matches) {
      nextText += jsonText.slice(last, match.start) + replaceText;
      last = match.end;
    }
    nextText += jsonText.slice(last);
    onChangeText(nextText);
    setMatchIndex(0);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }

  return (
    <>
      <View style={styles.jsonFindPanel}>
        <View style={styles.jsonFindRow}>
          <TextInput
            value={findText}
            onChangeText={handleFindChange}
            placeholder={t('templates.jsonFindPlaceholder')}
            placeholderTextColor={fg(colors.muted)}
            autoCapitalize="none"
            autoCorrect={false}
            style={[styles.input, styles.jsonFindInput]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('templates.jsonFindPrevious')}
            disabled={!hasMatches}
            onPress={handlePrevious}
            style={[styles.jsonFindButton, !hasMatches && styles.disabledButton]}
          >
            <Text style={styles.jsonFindButtonText}>{t('templates.jsonFindPreviousShort')}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('templates.jsonFindNext')}
            disabled={!hasMatches}
            onPress={handleNext}
            style={[styles.jsonFindButton, !hasMatches && styles.disabledButton]}
          >
            <Text style={styles.jsonFindButtonText}>{t('templates.jsonFindNextShort')}</Text>
          </Pressable>
          {findText.length > 0 ? (
            <Text style={styles.jsonFindCount}>
              {hasMatches
                ? t('templates.jsonMatchCount', { current: currentIndex + 1, total: matches.length })
                : t('templates.jsonNoMatches')}
            </Text>
          ) : null}
        </View>
        <View style={styles.jsonFindRow}>
          <TextInput
            value={replaceText}
            onChangeText={setReplaceText}
            placeholder={t('templates.jsonReplacePlaceholder')}
            placeholderTextColor={fg(colors.muted)}
            autoCapitalize="none"
            autoCorrect={false}
            style={[styles.input, styles.jsonFindInput]}
          />
          <Pressable
            accessibilityRole="button"
            disabled={!hasMatches}
            onPress={handleReplace}
            style={[styles.jsonFindButton, !hasMatches && styles.disabledButton]}
          >
            <Text style={styles.jsonFindButtonText}>{t('templates.jsonReplace')}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={!hasMatches}
            onPress={handleReplaceAll}
            style={[
              styles.jsonFindButton,
              styles.jsonFindButtonPrimary,
              !hasMatches && styles.disabledButton,
            ]}
          >
            <Text style={[styles.jsonFindButtonText, styles.jsonFindButtonTextPrimary]}>
              {t('templates.jsonReplaceAll')}
            </Text>
          </Pressable>
        </View>
      </View>
      <ScrollView
        ref={scrollRef}
        style={styles.jsonEditorScroll}
        nestedScrollEnabled
      >
        <View style={styles.jsonEditorBox}>
          <View
            pointerEvents="none"
            accessible={false}
            onLayout={(event) => setLayerHeight(event.nativeEvent.layout.height)}
            style={styles.jsonEditorLayer}
          >
            {lines.map((lineSegments, lineIndex) => (
              <RNText
                key={lineIndex}
                style={styles.jsonEditorLine}
                onLayout={(event) => {
                  lineYRef.current[lineIndex] = event.nativeEvent.layout.y;
                }}
              >
                {lineSegments.length === 0
                  ? '\u200B'
                  : lineSegments.map((segment, index) => (
                      <RNText
                        key={index}
                        style={
                          segment.highlight === 'current'
                            ? styles.jsonHighlightCurrent
                            : segment.highlight === 'match'
                              ? styles.jsonHighlightMatch
                              : undefined
                        }
                      >
                        {segment.text}
                      </RNText>
                    ))}
              </RNText>
            ))}
          </View>
          <TextInput
            value={jsonText}
            onChangeText={onChangeText}
            multiline
            scrollEnabled={false}
            textAlignVertical="top"
            autoCapitalize="none"
            autoCorrect={false}
            style={[styles.jsonEditorInput, layerHeight !== null && { height: layerHeight }]}
          />
        </View>
      </ScrollView>
    </>
  );
}
