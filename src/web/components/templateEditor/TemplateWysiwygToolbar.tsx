import {
  createElement,
  useMemo,
  type CSSProperties,
  type ChangeEvent,
  type MutableRefObject,
} from 'react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  Bold,
  Check,
  Crop,
  Edit3,
  Italic,
  Lock,
  LockOpen,
  Minus,
  Plus,
  RemoveFormatting,
  Sparkles,
  TextAlignCenter,
  TextAlignEnd,
  TextAlignStart,
  Underline,
} from 'lucide-react-native';
import { Platform, Pressable, TextInput, View } from 'react-native';
import { useTranslation } from '../../i18n';
import type { PresentationTextOverlay, PresentationTextStyle } from '../../lib/presentation';
import {
  TEMPLATE_FONT_GROUPS,
  resolveTemplateFontValue,
} from '../../lib/templateFonts';
import type { SlideAlignment } from '../../lib/templateEditorOps';
import {
  cssColorToHex6,
  type WysiwygEditorHandle,
  type WysiwygSelectionState,
} from '../../lib/wysiwygHtml';
import { PropertySelect } from '../TemplatePropertiesControls';
import { TEXT_SWATCHES } from './TemplateEditorControls';
import { templateEditorStyles as styles } from './templateEditorStyles';
import { Text } from '../AppText';
import { fg } from '@saicommons/drawer';

interface TemplateWysiwygToolbarProps {
  activeTextStyle: PresentationTextStyle | null;
  selectedTextOverlay: PresentationTextOverlay | null;
  isInlineEditing: boolean;
  hasSelection: boolean;
  hasUnlockedSelection: boolean;
  allSelectedLocked: boolean;
  selectionState: WysiwygSelectionState;
  wysiwygHandleRef: MutableRefObject<WysiwygEditorHandle | null>;
  onPatchTextStyle: (patch: Partial<PresentationTextStyle>) => void;
  onClearOverlayFormatting: () => void;
  onAlignSelection: (alignment: SlideAlignment) => void;
  onToggleLock: () => void;
  onTrimToText: () => void;
  onTrimAndCenterAllText: () => void;
  canTrimAndCenterAllText: boolean;
  onToggleInlineEdit: () => void;
}

const WEB_COLOR_SWATCH_INPUT_STYLE: CSSProperties = {
  width: 24,
  height: 24,
  padding: 1,
  border: '1px solid #D1D5DB',
  borderRadius: 5,
  boxSizing: 'border-box',
  flexShrink: 0,
};

function toPickerHex(raw?: string | null): string {
  const hex = raw ? cssColorToHex6(raw) : null;
  return hex ? `#${hex.toLowerCase()}` : '#ffffff';
}

/**
 * Renders the permanent Row 2 (typography & color) and Row 3 (alignment & quick tools)
 * inside the slide editor toolbar dock. Controls disable cleanly when inapplicable.
 */
export function TemplateWysiwygToolbar({
  activeTextStyle,
  selectedTextOverlay,
  isInlineEditing,
  hasSelection,
  hasUnlockedSelection,
  allSelectedLocked,
  selectionState,
  wysiwygHandleRef,
  onPatchTextStyle,
  onClearOverlayFormatting,
  onAlignSelection,
  onToggleLock,
  onTrimToText,
  onTrimAndCenterAllText,
  canTrimAndCenterAllText,
  onToggleInlineEdit,
}: TemplateWysiwygToolbarProps) {
  const { t } = useTranslation();

  const fontGroups = useMemo(
    () =>
      TEMPLATE_FONT_GROUPS.map((group) => ({
        label: group.label,
        options: group.options.map((opt) => ({
          label: opt.label,
          value: opt.value,
          fontFamily: opt.value ? opt.label : undefined,
        })),
      })),
    [],
  );

  const hasTextStyle = Boolean(activeTextStyle);
  const canEditSelectionRich = Boolean(selectedTextOverlay) && isInlineEditing && selectionState.hasSelection;
  const canClearFormatting = Boolean(selectedTextOverlay);
  const canTrim = Boolean(selectedTextOverlay) && !allSelectedLocked;
  const canToggleInlineEdit = Boolean(selectedTextOverlay);

  const parsedFontSize = Number.parseInt(String(activeTextStyle?.fontSize || '28'), 10);
  const displayFontSize = Number.isFinite(parsedFontSize) ? parsedFontSize : 28;
  const resolvedFontValue = resolveTemplateFontValue(activeTextStyle?.fontFamily);

  const isWholeBold =
    activeTextStyle?.fontWeight === 'bold' || activeTextStyle?.fontWeight === '700';
  const isWholeItalic = activeTextStyle?.fontStyle === 'italic';
  const isBoldActive = canEditSelectionRich ? selectionState.bold : hasTextStyle && isWholeBold;
  const isItalicActive = canEditSelectionRich
    ? selectionState.italic
    : hasTextStyle && isWholeItalic;
  const isUnderlineActive = canEditSelectionRich && selectionState.underline;

  const activeColor = toPickerHex(
    canEditSelectionRich && selectionState.color
      ? selectionState.color
      : activeTextStyle?.color || '#ffffff',
  );

  const currentAlign = activeTextStyle?.textAlign || 'center';
  const currentVerticalAlign = activeTextStyle?.verticalAlign || 'top';

  const preserveSelectionProps =
    Platform.OS === 'web'
      ? ({
          onMouseDown: (event: { preventDefault: () => void }) => {
            event.preventDefault();
          },
        } as object)
      : {};

  function setFontSize(next: number) {
    if (!hasTextStyle) return;
    onPatchTextStyle({ fontSize: `${Math.max(8, Math.round(next))}px` });
  }

  function handleBold() {
    if (!hasTextStyle) return;
    if (canEditSelectionRich && wysiwygHandleRef.current?.applyCommand('bold')) return;
    onPatchTextStyle({ fontWeight: isWholeBold ? 'normal' : 'bold' });
  }

  function handleItalic() {
    if (!hasTextStyle) return;
    if (canEditSelectionRich && wysiwygHandleRef.current?.applyCommand('italic')) return;
    onPatchTextStyle({ fontStyle: isWholeItalic ? 'normal' : 'italic' });
  }

  function handleUnderline() {
    if (!canEditSelectionRich) return;
    wysiwygHandleRef.current?.applyCommand('underline');
  }

  function handleClear() {
    if (!canClearFormatting) return;
    if (canEditSelectionRich && wysiwygHandleRef.current?.applyCommand('clear')) return;
    onClearOverlayFormatting();
  }

  function handleColor(hex: string) {
    if (!hasTextStyle) return;
    if (canEditSelectionRich && wysiwygHandleRef.current?.applyColor(hex)) return;
    onPatchTextStyle({ color: hex });
  }

  return (
    <>
      {/* Row 2: Typography & Color */}
      <View style={styles.toolbarRow}>
        <View style={[styles.wysiwygFontSelectWrap, !hasTextStyle && styles.disabledButton]}>
          <PropertySelect
            compact
            title={t('templates.fontFamilyLabel')}
            accessibilityLabel={t('templates.fontFamilyLabel')}
            value={resolvedFontValue}
            groups={fontGroups}
            disabled={!hasTextStyle}
            onChange={(nextFont) => onPatchTextStyle({ fontFamily: nextFont || undefined })}
          />
        </View>

        <View style={styles.wysiwygSizeGroup}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('templates.decreaseFontSize')}
            disabled={!hasTextStyle}
            onPress={() => setFontSize(displayFontSize - 2)}
            {...preserveSelectionProps}
            style={[styles.wysiwygIconBtn, !hasTextStyle && styles.disabledButton]}
          >
            <Minus size={12} color="#374151" />
          </Pressable>
          <TextInput
            accessibilityLabel={t('templates.fontSizeLabel')}
            value={hasTextStyle ? String(displayFontSize) : ''}
            editable={hasTextStyle}
            placeholder="—"
            placeholderTextColor="#9CA3AF"
            keyboardType="numeric"
            onChangeText={(raw) => {
              const parsed = Number.parseInt(raw, 10);
              if (!Number.isFinite(parsed)) return;
              setFontSize(parsed);
            }}
            style={[styles.wysiwygSizeInput, !hasTextStyle && styles.disabledButton]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('templates.increaseFontSize')}
            disabled={!hasTextStyle}
            onPress={() => setFontSize(displayFontSize + 2)}
            {...preserveSelectionProps}
            style={[styles.wysiwygIconBtn, !hasTextStyle && styles.disabledButton]}
          >
            <Plus size={12} color="#374151" />
          </Pressable>
        </View>

        <View style={styles.wysiwygDivider} />

        <View style={styles.wysiwygBtnGroup}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('templates.formatSelectionBold')}
            accessibilityState={{ selected: isBoldActive, disabled: !hasTextStyle }}
            disabled={!hasTextStyle}
            onPress={handleBold}
            {...preserveSelectionProps}
            style={[
              styles.wysiwygIconBtn,
              isBoldActive && styles.wysiwygIconBtnActive,
              !hasTextStyle && styles.disabledButton,
            ]}
          >
            <Bold size={13} color={fg(isBoldActive ? '#FFFFFF' : '#374151')} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('templates.formatSelectionItalic')}
            accessibilityState={{ selected: isItalicActive, disabled: !hasTextStyle }}
            disabled={!hasTextStyle}
            onPress={handleItalic}
            {...preserveSelectionProps}
            style={[
              styles.wysiwygIconBtn,
              isItalicActive && styles.wysiwygIconBtnActive,
              !hasTextStyle && styles.disabledButton,
            ]}
          >
            <Italic size={13} color={fg(isItalicActive ? '#FFFFFF' : '#374151')} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('templates.formatSelectionUnderline')}
            accessibilityState={{ selected: isUnderlineActive, disabled: !canEditSelectionRich }}
            disabled={!canEditSelectionRich}
            onPress={handleUnderline}
            {...preserveSelectionProps}
            style={[
              styles.wysiwygIconBtn,
              isUnderlineActive && styles.wysiwygIconBtnActive,
              !canEditSelectionRich && styles.disabledButton,
            ]}
          >
            <Underline size={13} color={fg(isUnderlineActive ? '#FFFFFF' : '#374151')} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('templates.clearTextFormatting')}
            accessibilityState={{ disabled: !canClearFormatting }}
            disabled={!canClearFormatting}
            onPress={handleClear}
            {...preserveSelectionProps}
            style={[styles.wysiwygIconBtn, !canClearFormatting && styles.disabledButton]}
          >
            <RemoveFormatting size={13} color="#374151" />
          </Pressable>
        </View>

        <View style={styles.wysiwygDivider} />

        <View style={styles.wysiwygBtnGroup}>
          {Platform.OS === 'web'
            ? createElement('input', {
                type: 'color',
                value: activeColor,
                disabled: !hasTextStyle,
                'aria-label': t('templates.formatSelectionColor'),
                title: t('templates.formatSelectionColor'),
                onInput: (event: ChangeEvent<HTMLInputElement>) => {
                  handleColor(event.target.value);
                },
                onChange: (event: ChangeEvent<HTMLInputElement>) => {
                  handleColor(event.target.value);
                },
                style: {
                  ...WEB_COLOR_SWATCH_INPUT_STYLE,
                  cursor: hasTextStyle ? 'pointer' : 'not-allowed',
                  opacity: hasTextStyle ? 1 : 0.4,
                },
              })
            : null}
          {TEXT_SWATCHES.map((swatch) => {
            const isMatch = hasTextStyle && activeColor.toLowerCase() === swatch.toLowerCase();
            return (
              <Pressable
                key={swatch}
                accessibilityRole="button"
                accessibilityLabel={t('centers.selectColor', { color: swatch })}
                disabled={!hasTextStyle}
                onPress={() => handleColor(swatch)}
                {...preserveSelectionProps}
                style={[
                  styles.wysiwygSwatchDot,
                  { backgroundColor: swatch },
                  isMatch && styles.wysiwygSwatchDotActive,
                  !hasTextStyle && styles.disabledButton,
                ]}
              />
            );
          })}
        </View>
      </View>

      {/* Row 3: Text Alignment, Element Alignment & Quick Tools */}
      <View style={styles.toolbarRow}>
        {/* Text horizontal alignment */}
        <View style={styles.wysiwygGroupColumn}>
        <Text style={styles.wysiwygGroupLabel}>{t('templates.textHeading')}</Text>
        <View style={styles.wysiwygBtnGroup}>
          {(
            [
              { align: 'left', label: t('templates.alignLeft'), Icon: TextAlignStart },
              { align: 'center', label: t('templates.alignCenter'), Icon: TextAlignCenter },
              { align: 'right', label: t('templates.alignRight'), Icon: TextAlignEnd },
            ] as const
          ).map(({ align, label, Icon }) => {
            const active = hasTextStyle && currentAlign === align;
            return (
              <Pressable
                key={align}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ selected: active, disabled: !hasTextStyle }}
                disabled={!hasTextStyle}
                onPress={() => onPatchTextStyle({ textAlign: align })}
                {...preserveSelectionProps}
                style={[
                  styles.wysiwygIconBtn,
                  active && styles.wysiwygIconBtnActive,
                  !hasTextStyle && styles.disabledButton,
                ]}
              >
                <Icon size={13} color={fg(active ? '#FFFFFF' : '#374151')} />
              </Pressable>
            );
          })}
        </View>
        </View>

        {/* Text vertical alignment */}
        <View style={styles.wysiwygGroupColumn}>
        <Text style={styles.wysiwygGroupLabel}>{t('templates.textHeading')}</Text>
        <View style={styles.wysiwygBtnGroup}>
          {(
            [
              { align: 'top', label: t('templates.alignTop'), Icon: AlignStartHorizontal },
              { align: 'middle', label: t('templates.alignMiddle'), Icon: AlignCenterHorizontal },
              { align: 'bottom', label: t('templates.alignBottom'), Icon: AlignEndHorizontal },
            ] as const
          ).map(({ align, label, Icon }) => {
            const active = hasTextStyle && currentVerticalAlign === align;
            return (
              <Pressable
                key={align}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ selected: active, disabled: !hasTextStyle }}
                disabled={!hasTextStyle}
                onPress={() => onPatchTextStyle({ verticalAlign: align })}
                {...preserveSelectionProps}
                style={[
                  styles.wysiwygIconBtn,
                  active && styles.wysiwygIconBtnActive,
                  !hasTextStyle && styles.disabledButton,
                ]}
              >
                <Icon size={13} color={fg(active ? '#FFFFFF' : '#374151')} />
              </Pressable>
            );
          })}
        </View>
        </View>

        <View style={styles.wysiwygDivider} />

        {/* Element horizontal alignment (slide / group) */}
        <View style={styles.wysiwygGroupColumn}>
        <Text style={styles.wysiwygGroupLabel}>{t('templates.elementHeading')}</Text>
        <View style={styles.wysiwygBtnGroup}>
          {(
            [
              { alignment: 'left', label: t('templates.alignGroupLeft'), Icon: AlignStartVertical },
              { alignment: 'center', label: t('templates.alignGroupCenter'), Icon: AlignCenterVertical },
              { alignment: 'right', label: t('templates.alignGroupRight'), Icon: AlignEndVertical },
            ] as const
          ).map(({ alignment, label, Icon }) => (
            <Pressable
              key={alignment}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityState={{ disabled: !hasUnlockedSelection }}
              disabled={!hasUnlockedSelection}
              onPress={() => onAlignSelection(alignment)}
              {...preserveSelectionProps}
              style={[styles.wysiwygIconBtn, !hasUnlockedSelection && styles.disabledButton]}
            >
              <Icon size={13} color="#374151" />
            </Pressable>
          ))}
        </View>
        </View>

        {/* Element vertical alignment (slide / group) */}
        <View style={styles.wysiwygGroupColumn}>
        <Text style={styles.wysiwygGroupLabel}>{t('templates.elementHeading')}</Text>
        <View style={styles.wysiwygBtnGroup}>
          {(
            [
              { alignment: 'top', label: t('templates.alignTop'), Icon: AlignVerticalJustifyStart },
              { alignment: 'middle', label: t('templates.alignMiddle'), Icon: AlignVerticalJustifyCenter },
              { alignment: 'bottom', label: t('templates.alignBottom'), Icon: AlignVerticalJustifyEnd },
            ] as const
          ).map(({ alignment, label, Icon }) => (
            <Pressable
              key={alignment}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityState={{ disabled: !hasUnlockedSelection }}
              disabled={!hasUnlockedSelection}
              onPress={() => onAlignSelection(alignment)}
              {...preserveSelectionProps}
              style={[styles.wysiwygIconBtn, !hasUnlockedSelection && styles.disabledButton]}
            >
              <Icon size={13} color="#374151" />
            </Pressable>
          ))}
        </View>
        </View>

        <View style={styles.wysiwygDivider} />

        {/* Lock / Unlock Position */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(
            allSelectedLocked ? 'templates.unlockPosition' : 'templates.lockPosition',
          )}
          accessibilityState={{ selected: allSelectedLocked, disabled: !hasSelection }}
          disabled={!hasSelection}
          onPress={onToggleLock}
          {...preserveSelectionProps}
          style={[
            styles.wysiwygIconBtn,
            allSelectedLocked && styles.wysiwygIconBtnLocked,
            !hasSelection && styles.disabledButton,
          ]}
        >
          {allSelectedLocked ? (
            <LockOpen size={13} color="#B45309" />
          ) : (
            <Lock size={13} color="#374151" />
          )}
        </Pressable>

        {/* Trim to Text */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('templates.trimToText')}
          accessibilityState={{ disabled: !canTrim }}
          disabled={!canTrim}
          onPress={onTrimToText}
          {...preserveSelectionProps}
          style={[styles.wysiwygIconBtn, !canTrim && styles.disabledButton]}
        >
          <Crop size={13} color="#374151" />
        </Pressable>

        {/* Trim & Center All Text */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('templates.trimAndCenterAllText')}
          accessibilityState={{ disabled: !canTrimAndCenterAllText }}
          disabled={!canTrimAndCenterAllText}
          onPress={onTrimAndCenterAllText}
          {...preserveSelectionProps}
          style={[styles.wysiwygIconBtn, !canTrimAndCenterAllText && styles.disabledButton]}
        >
          <Sparkles size={13} color="#B45309" />
        </Pressable>

        {/* Edit on Slide / Done */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(isInlineEditing ? 'templates.doneEditingText' : 'templates.editInline')}
          accessibilityState={{ disabled: !canToggleInlineEdit }}
          disabled={!canToggleInlineEdit}
          onPress={onToggleInlineEdit}
          {...preserveSelectionProps}
          style={[
            styles.wysiwygModeBtn,
            isInlineEditing ? styles.wysiwygDoneBtn : styles.wysiwygEditBtn,
            !canToggleInlineEdit && styles.disabledButton,
          ]}
        >
          {isInlineEditing ? (
            <Check size={12} color="#FFFFFF" />
          ) : (
            <Edit3 size={12} color="#FFFFFF" />
          )}
          <Text style={styles.wysiwygModeBtnText}>
            {t(isInlineEditing ? 'templates.doneEditingText' : 'templates.editInline')}
          </Text>
        </Pressable>
      </View>
    </>
  );
}
