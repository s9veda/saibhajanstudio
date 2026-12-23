import { useRef, useState, type ComponentRef } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react-native';
import { Pressable, ScrollView, View } from 'react-native';
import { templateEditorStyles as styles } from './templateEditorStyles';
import { Text } from '../AppText';

interface TemplateJsonTreeProps {
  jsonText: string;
  invalidMessage: string;
  focusPath?: string | null;
}

interface TreeRow {
  kind: 'node' | 'close';
  path: string;
  label?: string;
  value?: unknown;
  depth: number;
  isContainer?: boolean;
  isOpen?: boolean;
  entryCount?: number;
  closeBrace?: string;
}

function summaryForEntries(count: number): string {
  const noun = count === 1 ? 'item' : 'items';
  return `${count} ${noun}`;
}

function primitiveStyle(value: unknown) {
  if (value === null) return styles.jsonTreeNull;
  if (typeof value === 'string') return styles.jsonTreeString;
  if (typeof value === 'number') return styles.jsonTreeNumber;
  if (typeof value === 'boolean') return styles.jsonTreeBoolean;
  return styles.jsonTreeKey;
}

function formatPrimitive(value: unknown): string {
  if (typeof value === 'string') return JSON.stringify(value);
  return String(value);
}

function isObjectValue(value: unknown): boolean {
  return value !== null && typeof value === 'object';
}

function isOpenByDefault(path: string): boolean {
  const depth = path === '' ? 0 : path.split('/').length - 1;
  return depth < 2;
}

function ancestorPaths(path: string): string[] {
  if (!path) return [''];
  const segments = path.split('/');
  const result: string[] = [];
  for (let i = 0; i < segments.length - 1; i += 1) {
    result.push(segments.slice(0, i + 1).join('/'));
  }
  return result;
}

function buildRows(
  value: unknown,
  path: string,
  depth: number,
  label: string | undefined,
  toggled: Record<string, boolean>,
  rows: TreeRow[],
) {
  if (!isObjectValue(value)) {
    rows.push({ kind: 'node', path, label, value, depth, isContainer: false });
    return;
  }

  const isArray = Array.isArray(value);
  const isOpen = toggled[path] ?? isOpenByDefault(path);
  const closeBrace = isArray ? ']' : '}';
  const entries: [string, unknown][] = isArray
    ? (value as unknown[]).map((item, index) => [String(index), item])
    : Object.entries(value as Record<string, unknown>);

  rows.push({
    kind: 'node',
    path,
    label,
    value,
    depth,
    isContainer: true,
    isOpen,
    entryCount: entries.length,
  });
  if (!isOpen) return;

  for (const [key, child] of entries) {
    buildRows(child, `${path}/${key}`, depth + 1, key, toggled, rows);
  }
  rows.push({ kind: 'close', path: `${path}::close`, depth, closeBrace });
}

export function TemplateJsonTree({ jsonText, invalidMessage, focusPath = null }: TemplateJsonTreeProps) {
  const [toggled, setToggled] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    if (focusPath) {
      for (const ancestor of ancestorPaths(focusPath)) initial[ancestor] = true;
    }
    return initial;
  });
  const scrollRef = useRef<ComponentRef<typeof ScrollView> | null>(null);
  const scrolledForPathRef = useRef<string | null>(null);

  let parsed: unknown;
  let parseFailed = false;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    parseFailed = true;
  }

  if (parseFailed) {
    return (
      <View style={[styles.jsonTreeBox, styles.jsonTreeInvalidBox]}>
        <Text style={styles.jsonTreeInvalidText}>{invalidMessage}</Text>
      </View>
    );
  }

  function handleToggle(path: string) {
    setToggled((prev) => ({
      ...prev,
      [path]: !(prev[path] ?? isOpenByDefault(path)),
    }));
  }

  const rows: TreeRow[] = [];
  buildRows(parsed, '', 0, undefined, toggled, rows);

  return (
    <View style={styles.jsonTreeBox}>
      <ScrollView
        ref={scrollRef}
        style={styles.jsonTreeScroll}
        contentContainerStyle={styles.jsonTreeScrollContent}
        nestedScrollEnabled
      >
        {rows.map((row) => {
          const highlight = focusPath !== null && row.kind === 'node' && row.path === focusPath;
          const handleLayout = highlight
            ? (event: { nativeEvent: { layout: { y: number } } }) => {
                if (scrolledForPathRef.current === focusPath) return;
                scrolledForPathRef.current = focusPath;
                const y = Math.max(0, event.nativeEvent.layout.y - 40);
                scrollRef.current?.scrollTo({ y, animated: true });
              }
            : undefined;
          const indent = { paddingLeft: row.depth * 14 };

          if (row.kind === 'close') {
            return (
              <View key={row.path} style={[styles.jsonTreeRow, indent]} onLayout={undefined}>
                <Text style={styles.jsonTreeKey}>{row.closeBrace}</Text>
              </View>
            );
          }

          if (!row.isContainer) {
            return (
              <View
                key={row.path}
                style={[styles.jsonTreeRow, indent, highlight && styles.jsonTreeRowHighlight]}
                onLayout={handleLayout}
              >
                <View style={styles.jsonTreeSpacer} />
                {row.label !== undefined ? (
                  <Text style={styles.jsonTreeKey}>{row.label}: </Text>
                ) : null}
                <Text style={primitiveStyle(row.value)}>{formatPrimitive(row.value)}</Text>
              </View>
            );
          }

          const isArray = Array.isArray(row.value);
          const openBrace = isArray ? '[' : '{';
          const closeBrace = isArray ? ']' : '}';

          return (
            <Pressable
              key={row.path}
              accessibilityRole="button"
              accessibilityState={{ expanded: Boolean(row.isOpen) }}
              onPress={() => handleToggle(row.path)}
              onLayout={handleLayout}
              style={[styles.jsonTreeRow, indent, highlight && styles.jsonTreeRowHighlight]}
            >
              {row.isOpen
                ? <ChevronDown size={12} color="#6B7280" />
                : <ChevronRight size={12} color="#6B7280" />}
              {row.label !== undefined ? (
                <Text style={styles.jsonTreeKey}>{row.label}: </Text>
              ) : null}
              <Text style={styles.jsonTreeKey}>{openBrace}</Text>
              {row.isOpen ? null : (
                <Text style={styles.jsonTreeSummary}>
                  {' '}{summaryForEntries(row.entryCount ?? 0)}{closeBrace}
                </Text>
              )}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}
