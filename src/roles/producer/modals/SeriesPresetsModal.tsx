// src/components/modals/SeriesPresetsModal.tsx
import React, { useState, useEffect, useCallback } from 'react';
import {
  X,
  Plus,
  Sliders,
  Type,
  ShieldCheck,
  Edit2,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Sparkles,
  ToggleLeft,
  ToggleRight,
  Save,
  Check,
} from 'lucide-react';
import {
  seriesService,
  TypographyPresetDto,
  CreateTypographyPresetRequest,
  ConsistencyRuleDto,
  CreateConsistencyRuleRequest,
} from '@/services/series.service';
import { bibleService, BibleEntryDto } from '@/services/bible.service';
import { useConfirm } from '@/shared/context/ConfirmContext';
import { Modal } from '@/shared/ui';
import { useTranslation } from '@/lib/i18n';
import { isImeComposing } from '@/lib/keyboard';

interface SeriesPresetsModalProps {
  isOpen: boolean;
  seriesId: string;
  seriesTitle: string;
  onClose: () => void;
  onShowToast?: (title: string, desc: string) => void;
}

const COMMON_FONTS = [
  'Wild Words',
  'Anime Ace',
  'CC Astro City',
  'Manga Temple',
  'Bangers',
  'Comic Neue',
  'Inter',
  'Arial',
];

const USAGE_TYPES = ['Dialogue', 'Shout', 'Thought', 'Narrative', 'SFX', 'Custom'];
const RULE_TYPES = [
  'BannedPattern',
  'DialogueOverflow',
  'CharacterDeath',
  'PropAvailability',
] as const;
type ValidRuleType = (typeof RULE_TYPES)[number];
const SEVERITIES = ['Info', 'Warning', 'Error'] as const;

function normalizeRuleType(raw?: string | null): ValidRuleType | null {
  if (!raw) return null;
  const lower = raw.trim().toLowerCase();
  return RULE_TYPES.find((rt) => rt.toLowerCase() === lower) ?? null;
}

function parseRuleConfig(json?: string | null): Record<string, unknown> {
  if (!json) return {};
  try {
    const parsed = JSON.parse(json);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function readConfigField(cfg: Record<string, unknown>, camel: string, pascal: string): unknown {
  return cfg[camel] ?? cfg[pascal];
}

function isCharacterEntry(entry: BibleEntryDto): boolean {
  return entry.category === 'Character' || entry.category === 0;
}

export const SeriesPresetsModal: React.FC<SeriesPresetsModalProps> = ({
  isOpen,
  seriesId,
  seriesTitle,
  onClose,
  onShowToast,
}) => {
  const { t } = useTranslation('production');
  const confirm = useConfirm();
  const [activeTab, setActiveTab] = useState<'typography' | 'consistency'>('typography');

  // Typography Presets State
  const [presets, setPresets] = useState<TypographyPresetDto[]>([]);
  const [loadingPresets, setLoadingPresets] = useState(false);
  const [showAddPreset, setShowAddPreset] = useState(false);
  const [editingPreset, setEditingPreset] = useState<TypographyPresetDto | null>(null);

  // Typography Form State
  const [presetName, setPresetName] = useState('');
  const [fontFamily, setFontFamily] = useState('Anime Ace');
  const [fontSize, setFontSize] = useState(14);
  const [fontWeight, setFontWeight] = useState(400);
  const [fontStyle, setFontStyle] = useState('Normal');
  const [lineHeight, setLineHeight] = useState(1.2);
  const [letterSpacing, setLetterSpacing] = useState(0);
  const [textAlign, setTextAlign] = useState('Center');
  const [usageType, setUsageType] = useState('Dialogue');
  const [isDefault, setIsDefault] = useState(false);

  // Consistency Rules State
  const [rules, setRules] = useState<ConsistencyRuleDto[]>([]);
  const [loadingRules, setLoadingRules] = useState(false);
  const [bibleEntries, setBibleEntries] = useState<BibleEntryDto[]>([]);
  const [showAddRule, setShowAddRule] = useState(false);
  const [editingRule, setEditingRule] = useState<ConsistencyRuleDto | null>(null);

  // Consistency Form State
  const [ruleName, setRuleName] = useState('');
  const [ruleType, setRuleType] = useState<string>('BannedPattern');
  const [legacyRuleType, setLegacyRuleType] = useState<string | null>(null);
  const [ruleDescription, setRuleDescription] = useState('');
  const [ruleSeverity, setRuleSeverity] = useState('Warning');
  const [rulePattern, setRulePattern] = useState('');
  const [ruleMaxChars, setRuleMaxChars] = useState('');
  const [ruleCharacterId, setRuleCharacterId] = useState('');
  const [ruleDiesAtChapter, setRuleDiesAtChapter] = useState('');
  const [ruleRevivesAtChapter, setRuleRevivesAtChapter] = useState('');
  const [ruleEntryId, setRuleEntryId] = useState('');
  const [ruleNotBeforeChapter, setRuleNotBeforeChapter] = useState('');
  const [ruleIsEnabled, setRuleIsEnabled] = useState(true);
  const [ruleFormError, setRuleFormError] = useState<string | null>(null);

  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const characterEntries = bibleEntries.filter(isCharacterEntry);

  // Fetch Typography Presets
  const fetchPresets = useCallback(async () => {
    if (!seriesId) return;
    setLoadingPresets(true);
    setError(null);
    try {
      const data = await seriesService.getTypographyPresets(seriesId);
      setPresets(data || []);
    } catch (err: any) {
      setError(err.message || t('producer.seriesPresetsModal.loadPresetsError'));
    } finally {
      setLoadingPresets(false);
    }
  }, [seriesId, t]);

  // Fetch Consistency Rules & Series Bible Entries
  const fetchRules = useCallback(async () => {
    if (!seriesId) return;
    setLoadingRules(true);
    setError(null);
    try {
      const data = await seriesService.getConsistencyRules(seriesId);
      setRules(data || []);
    } catch (err: any) {
      setError(err.message || t('producer.seriesPresetsModal.loadRulesError'));
    } finally {
      setLoadingRules(false);
    }
  }, [seriesId, t]);

  const fetchBibleEntries = useCallback(async () => {
    if (!seriesId) return;
    try {
      const bible = await bibleService.getSeriesBible(seriesId);
      setBibleEntries(bible?.entries || []);
    } catch {
      setBibleEntries([]);
    }
  }, [seriesId]);

  useEffect(() => {
    if (isOpen) {
      if (activeTab === 'typography') fetchPresets();
      if (activeTab === 'consistency') {
        fetchRules();
        fetchBibleEntries();
      }
    }
  }, [isOpen, activeTab, fetchPresets, fetchRules, fetchBibleEntries]);

  if (!isOpen) return null;

  // ── Typography Preset Handlers ──
  const handleSavePreset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!presetName.trim()) return;
    setActionLoading(true);
    try {
      const payload: CreateTypographyPresetRequest = {
        name: presetName.trim(),
        fontFamily,
        fontSize: Number(fontSize),
        fontWeight: Number(fontWeight),
        fontStyle,
        lineHeight: Number(lineHeight),
        letterSpacing: Number(letterSpacing),
        textAlign,
        usageType,
        isDefault,
      };

      if (editingPreset) {
        await seriesService.updateTypographyPreset(seriesId, editingPreset.id, payload);
        onShowToast?.(
          t('producer.seriesPresetsModal.presetUpdatedTitle'),
          t('producer.seriesPresetsModal.presetUpdatedDesc', { name: payload.name }),
        );
      } else {
        await seriesService.createTypographyPreset(seriesId, payload);
        onShowToast?.(
          t('producer.seriesPresetsModal.presetCreatedTitle'),
          t('producer.seriesPresetsModal.presetCreatedDesc', { name: payload.name }),
        );
      }

      setShowAddPreset(false);
      setEditingPreset(null);
      resetPresetForm();
      await fetchPresets();
    } catch (err: any) {
      onShowToast?.(t('producer.seriesPresetsModal.presetErrorTitle'), err.message);
    } finally {
      setActionLoading(false);
    }
  };

  const handleStartEditPreset = (p: TypographyPresetDto) => {
    setEditingPreset(p);
    setPresetName(p.name);
    setFontFamily(p.fontFamily);
    setFontSize(p.fontSize);
    setFontWeight(p.fontWeight);
    setFontStyle(p.fontStyle);
    setLineHeight(p.lineHeight);
    setLetterSpacing(p.letterSpacing);
    setTextAlign(p.textAlign);
    setUsageType(p.usageType);
    setIsDefault(p.isDefault);
    setShowAddPreset(true);
  };

  const handleDeletePreset = async (p: TypographyPresetDto) => {
    if (
      !(await confirm({
        title: t('producer.seriesPresetsModal.deletePresetTitle', { name: p.name }),
        description: t('producer.seriesPresetsModal.deletePresetDesc'),
        confirmText: t('producer.seriesPresetsModal.deletePresetConfirm'),
        cancelText: t('producer.seriesPresetsModal.keepBtn'),
        variant: 'danger',
      }))
    )
      return;
    setActionLoading(true);
    try {
      await seriesService.deleteTypographyPreset(seriesId, p.id);
      onShowToast?.(
        t('producer.seriesPresetsModal.deletedTitle'),
        t('producer.seriesPresetsModal.deletedPresetDesc', { name: p.name }),
      );
      await fetchPresets();
    } catch (err: any) {
      onShowToast?.(t('producer.seriesPresetsModal.deleteErrorTitle'), err.message);
    } finally {
      setActionLoading(false);
    }
  };

  const resetPresetForm = () => {
    setPresetName('');
    setFontFamily('Anime Ace');
    setFontSize(14);
    setFontWeight(400);
    setFontStyle('Normal');
    setLineHeight(1.2);
    setLetterSpacing(0);
    setTextAlign('Center');
    setUsageType('Dialogue');
    setIsDefault(false);
  };

  // ── Consistency Rule Handlers ──
  const handleFormKeyDown = (e: React.KeyboardEvent<HTMLFormElement>) => {
    if (e.key === 'Enter' && isImeComposing(e)) {
      e.preventDefault();
    }
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setRuleFormError(null);
    if (!ruleName.trim()) return;

    const validType = normalizeRuleType(ruleType);
    if (!validType) {
      setRuleFormError(t('producer.seriesPresetsModal.legacyRuleTypeRequired'));
      return;
    }

    let pattern: string | undefined;
    let configurationJson: string | undefined;

    if (validType === 'BannedPattern') {
      const trimmedPattern = rulePattern.trim();
      if (!trimmedPattern) {
        setRuleFormError(t('producer.seriesPresetsModal.patternRequired'));
        return;
      }
      pattern = trimmedPattern;
    } else if (validType === 'DialogueOverflow') {
      const maxChars = Number(ruleMaxChars);
      if (!ruleMaxChars.trim() || !Number.isFinite(maxChars) || maxChars <= 0) {
        setRuleFormError(t('producer.seriesPresetsModal.maxCharsRequired'));
        return;
      }
      configurationJson = JSON.stringify({ maxChars: Math.trunc(maxChars) });
    } else if (validType === 'CharacterDeath') {
      if (!ruleCharacterId) {
        setRuleFormError(t('producer.seriesPresetsModal.characterRequired'));
        return;
      }
      const diesAtChapter = Number(ruleDiesAtChapter);
      if (!ruleDiesAtChapter.trim() || !Number.isFinite(diesAtChapter) || diesAtChapter < 1) {
        setRuleFormError(t('producer.seriesPresetsModal.diesAtChapterRequired'));
        return;
      }
      const cfg: { characterId: string; diesAtChapter: number; revivesAtChapter?: number } = {
        characterId: ruleCharacterId,
        diesAtChapter,
      };
      if (ruleRevivesAtChapter.trim() !== '') {
        cfg.revivesAtChapter = Number(ruleRevivesAtChapter);
      }
      configurationJson = JSON.stringify(cfg);
    } else if (validType === 'PropAvailability') {
      if (!ruleEntryId) {
        setRuleFormError(t('producer.seriesPresetsModal.bibleEntryRequired'));
        return;
      }
      const notBeforeChapter = Number(ruleNotBeforeChapter);
      if (
        !ruleNotBeforeChapter.trim() ||
        !Number.isFinite(notBeforeChapter) ||
        notBeforeChapter < 1
      ) {
        setRuleFormError(t('producer.seriesPresetsModal.notBeforeChapterRequired'));
        return;
      }
      configurationJson = JSON.stringify({
        entryId: ruleEntryId,
        notBeforeChapter,
      });
    }

    setActionLoading(true);
    try {
      const payload: CreateConsistencyRuleRequest = {
        name: ruleName.trim(),
        ruleType: validType,
        description: ruleDescription.trim() || undefined,
        severity: ruleSeverity,
        ...(pattern !== undefined ? { pattern } : {}),
        ...(configurationJson !== undefined ? { configurationJson } : {}),
        isEnabled: ruleIsEnabled,
      };

      if (editingRule) {
        await seriesService.updateConsistencyRule(seriesId, editingRule.id, payload);
        onShowToast?.(
          t('producer.seriesPresetsModal.ruleUpdatedTitle'),
          t('producer.seriesPresetsModal.ruleUpdatedDesc', { name: payload.name }),
        );
      } else {
        await seriesService.createConsistencyRule(seriesId, payload);
        onShowToast?.(
          t('producer.seriesPresetsModal.ruleCreatedTitle'),
          t('producer.seriesPresetsModal.ruleCreatedDesc', { name: payload.name }),
        );
      }

      setShowAddRule(false);
      setEditingRule(null);
      resetRuleForm();
      await fetchRules();
    } catch (err: any) {
      const msg = err?.message || t('producer.seriesPresetsModal.ruleErrorTitle');
      setRuleFormError(msg);
      onShowToast?.(t('producer.seriesPresetsModal.ruleErrorTitle'), msg);
    } finally {
      setActionLoading(false);
    }
  };

  const handleToggleRuleStatus = async (r: ConsistencyRuleDto) => {
    setError(null);
    try {
      const normalized = normalizeRuleType(r.ruleType);
      await seriesService.updateConsistencyRule(seriesId, r.id, {
        name: r.name,
        ruleType: normalized ?? r.ruleType,
        description: r.description || undefined,
        severity: r.severity,
        pattern: normalized === 'BannedPattern' ? r.pattern || undefined : undefined,
        configurationJson:
          normalized !== 'BannedPattern' ? r.configurationJson || undefined : undefined,
        isEnabled: !r.isEnabled,
      });
      await fetchRules();
    } catch (err: any) {
      const msg = err?.message || t('producer.seriesPresetsModal.genericErrorTitle');
      setError(msg);
      onShowToast?.(t('producer.seriesPresetsModal.genericErrorTitle'), msg);
    }
  };

  const handleStartEditRule = (r: ConsistencyRuleDto) => {
    const normalized = normalizeRuleType(r.ruleType);
    const cfg = parseRuleConfig(r.configurationJson);

    setEditingRule(r);
    setRuleName(r.name);
    setRuleType(normalized ?? '');
    setLegacyRuleType(normalized ? null : r.ruleType);
    setRuleDescription(r.description || '');
    setRuleSeverity(SEVERITIES.includes(r.severity as any) ? r.severity : 'Warning');
    setRulePattern(r.pattern || '');

    const maxCharsVal = readConfigField(cfg, 'maxChars', 'MaxChars');
    setRuleMaxChars(maxCharsVal !== undefined && maxCharsVal !== null ? String(maxCharsVal) : '');

    const charIdVal = readConfigField(cfg, 'characterId', 'CharacterId');
    setRuleCharacterId(charIdVal ? String(charIdVal) : '');

    const diesVal = readConfigField(cfg, 'diesAtChapter', 'DiesAtChapter');
    setRuleDiesAtChapter(diesVal !== undefined && diesVal !== null ? String(diesVal) : '');

    const revivesVal = readConfigField(cfg, 'revivesAtChapter', 'RevivesAtChapter');
    setRuleRevivesAtChapter(
      revivesVal !== undefined && revivesVal !== null ? String(revivesVal) : '',
    );

    const entryIdVal = readConfigField(cfg, 'entryId', 'EntryId');
    setRuleEntryId(entryIdVal ? String(entryIdVal) : '');

    const notBeforeVal = readConfigField(cfg, 'notBeforeChapter', 'NotBeforeChapter');
    setRuleNotBeforeChapter(
      notBeforeVal !== undefined && notBeforeVal !== null ? String(notBeforeVal) : '',
    );

    setRuleIsEnabled(r.isEnabled);
    setRuleFormError(null);
    setShowAddRule(true);
  };

  const handleDeleteRule = async (r: ConsistencyRuleDto) => {
    if (
      !(await confirm({
        title: t('producer.seriesPresetsModal.deleteRuleTitle', { name: r.name }),
        description: t('producer.seriesPresetsModal.deleteRuleDesc'),
        confirmText: t('producer.seriesPresetsModal.deleteRuleConfirm'),
        cancelText: t('producer.seriesPresetsModal.keepBtn'),
        variant: 'danger',
      }))
    )
      return;
    setActionLoading(true);
    try {
      await seriesService.deleteConsistencyRule(seriesId, r.id);
      onShowToast?.(
        t('producer.seriesPresetsModal.deletedTitle'),
        t('producer.seriesPresetsModal.deletedRuleDesc', { name: r.name }),
      );
      await fetchRules();
    } catch (err: any) {
      onShowToast?.(t('producer.seriesPresetsModal.deleteErrorTitle'), err.message);
    } finally {
      setActionLoading(false);
    }
  };

  const resetRuleForm = () => {
    setRuleName('');
    setRuleType('BannedPattern');
    setLegacyRuleType(null);
    setRuleDescription('');
    setRuleSeverity('Warning');
    setRulePattern('');
    setRuleMaxChars('');
    setRuleCharacterId('');
    setRuleDiesAtChapter('');
    setRuleRevivesAtChapter('');
    setRuleEntryId('');
    setRuleNotBeforeChapter('');
    setRuleIsEnabled(true);
    setRuleFormError(null);
  };

  const formatRuleConfigSummary = (r: ConsistencyRuleDto): string | null => {
    const normalized = normalizeRuleType(r.ruleType);
    if (normalized === 'BannedPattern' && r.pattern) {
      return t('producer.seriesPresetsModal.configSummary.pattern', { pattern: r.pattern });
    }
    const cfg = parseRuleConfig(r.configurationJson);
    if (normalized === 'DialogueOverflow') {
      const maxChars = readConfigField(cfg, 'maxChars', 'MaxChars');
      if (maxChars !== undefined && maxChars !== null) {
        return t('producer.seriesPresetsModal.configSummary.maxChars', { count: String(maxChars) });
      }
    }
    if (normalized === 'CharacterDeath') {
      const charId = readConfigField(cfg, 'characterId', 'CharacterId');
      const dies = readConfigField(cfg, 'diesAtChapter', 'DiesAtChapter');
      const revives = readConfigField(cfg, 'revivesAtChapter', 'RevivesAtChapter');
      if (dies !== undefined && dies !== null) {
        const entry = bibleEntries.find((e) => e.id === charId);
        const name = entry?.name || String(charId || '');
        if (revives !== undefined && revives !== null && String(revives) !== '') {
          return t('producer.seriesPresetsModal.configSummary.characterDeathRevives', {
            name,
            dies: String(dies),
            revives: String(revives),
          });
        }
        return t('producer.seriesPresetsModal.configSummary.characterDeath', {
          name,
          dies: String(dies),
        });
      }
    }
    if (normalized === 'PropAvailability') {
      const entryId = readConfigField(cfg, 'entryId', 'EntryId');
      const notBefore = readConfigField(cfg, 'notBeforeChapter', 'NotBeforeChapter');
      if (notBefore !== undefined && notBefore !== null) {
        const entry = bibleEntries.find((e) => e.id === entryId);
        const name = entry?.name || String(entryId || '');
        return t('producer.seriesPresetsModal.configSummary.propAvailability', {
          name,
          chapter: String(notBefore),
        });
      }
    }
    return null;
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size='lg'
      title={t('producer.seriesPresetsModal.modalTitle', { seriesTitle })}
      closeLabel={t('producer.seriesPresetsModal.closeLabel')}
    >
      <div className='bg-white border border-[#E7E7E7] rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl animate-in fade-in zoom-in-95 duration-150'>
        {/* Header */}
        <div className='p-5 border-b border-[#E7E7E7] flex items-center justify-between bg-[#FAF8F5] rounded-t-2xl'>
          <div className='flex items-center gap-3'>
            <div className='w-9 h-9 rounded-xl bg-[#FFF7ED] border border-[#FDBA74] flex items-center justify-center text-[#F97316] shadow-2xs'>
              <Sliders className='w-5 h-5' />
            </div>
            <div>
              <div className='flex items-center gap-2'>
                <span className='px-2 py-0.5 rounded bg-[#171717] text-white font-mono text-xs font-bold'>
                  NFR-08 // PRESETS &amp; RULES
                </span>
                <span className='text-xs text-[#888888] font-mono'>
                  Lettering &amp; Consistency
                </span>
              </div>
              <h2 className='text-base font-bold text-[#171717] mt-0.5'>
                {t('producer.seriesPresetsModal.modalTitle', { seriesTitle })}
              </h2>
            </div>
          </div>

          <button
            onClick={onClose}
            className='w-8 h-8 rounded-lg hover:bg-white border border-transparent hover:border-[#E7E7E7] flex items-center justify-center text-[#888888] hover:text-[#171717] transition-all cursor-pointer'
          >
            <X className='w-4 h-4' />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className='flex border-b border-[#E7E7E7] bg-[#FAF8F5] px-6 text-xs font-semibold'>
          <button
            onClick={() => setActiveTab('typography')}
            className={`py-3 px-4 border-b-2 transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === 'typography'
                ? 'border-[#F97316] text-[#F97316]'
                : 'border-transparent text-[#737373] hover:text-[#171717]'
            }`}
          >
            <Type className='w-4 h-4' />
            <span>Typography Presets ({presets.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('consistency')}
            className={`py-3 px-4 border-b-2 transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === 'consistency'
                ? 'border-[#F97316] text-[#F97316]'
                : 'border-transparent text-[#737373] hover:text-[#171717]'
            }`}
          >
            <ShieldCheck className='w-4 h-4' />
            <span>Consistency Rules ({rules.length})</span>
          </button>
        </div>

        {/* Content Body */}
        <div className='p-6 overflow-y-auto space-y-5 flex-1 custom-scrollbar text-xs'>
          {error && (
            <div className='p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl flex items-center gap-2'>
              <AlertCircle className='w-4 h-4 shrink-0' />
              <span>{error}</span>
            </div>
          )}

          {/* ═════════ TAB 1: TYPOGRAPHY PRESETS ═════════ */}
          {activeTab === 'typography' && (
            <div className='space-y-4'>
              <div className='flex items-center justify-between'>
                <p className='text-[#737373]'>{t('producer.seriesPresetsModal.typographyDesc')}</p>
                <button
                  onClick={() => {
                    resetPresetForm();
                    setEditingPreset(null);
                    setShowAddPreset(!showAddPreset);
                  }}
                  className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-semibold shadow-xs cursor-pointer'
                >
                  <Plus className='w-3.5 h-3.5' />
                  <span>
                    {showAddPreset
                      ? t('producer.seriesPresetsModal.closeBtn')
                      : t('producer.seriesPresetsModal.addPresetBtn')}
                  </span>
                </button>
              </div>

              {/* Add / Edit Preset Form */}
              {showAddPreset && (
                <form
                  onSubmit={handleSavePreset}
                  onKeyDown={handleFormKeyDown}
                  className='p-4 bg-[#FAF8F5] border border-[#E7E7E7] rounded-xl space-y-3 animate-in fade-in duration-150'
                >
                  <div className='font-bold text-xs text-[#171717] flex items-center gap-1.5'>
                    <Sparkles className='w-3.5 h-3.5 text-[#F97316]' />
                    <span>
                      {editingPreset
                        ? t('producer.seriesPresetsModal.editPresetHeading', {
                            name: editingPreset.name,
                          })
                        : t('producer.seriesPresetsModal.createPresetHeading')}
                    </span>
                  </div>

                  <div className='grid grid-cols-1 sm:grid-cols-3 gap-3'>
                    <div>
                      <label className='block font-semibold text-[#171717] mb-1'>
                        {t('producer.seriesPresetsModal.presetNameLabel')}
                      </label>
                      <input
                        type='text'
                        required
                        placeholder={t('producer.seriesPresetsModal.presetNamePlaceholder')}
                        value={presetName}
                        onChange={(e) => setPresetName(e.target.value)}
                        className='w-full px-3 py-1.5 bg-white border border-[#E7E7E7] rounded-lg focus:outline-none focus:border-[#F97316]'
                      />
                    </div>

                    <div>
                      <label className='block font-semibold text-[#171717] mb-1'>Font Family</label>
                      <select
                        value={fontFamily}
                        onChange={(e) => setFontFamily(e.target.value)}
                        className='w-full px-3 py-1.5 bg-white border border-[#E7E7E7] rounded-lg focus:outline-none focus:border-[#F97316]'
                      >
                        {COMMON_FONTS.map((f) => (
                          <option key={f} value={f}>
                            {f}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className='block font-semibold text-[#171717] mb-1'>
                        {t('producer.seriesPresetsModal.usageTypeLabel')}
                      </label>
                      <select
                        value={usageType}
                        onChange={(e) => setUsageType(e.target.value)}
                        className='w-full px-3 py-1.5 bg-white border border-[#E7E7E7] rounded-lg focus:outline-none focus:border-[#F97316]'
                      >
                        {USAGE_TYPES.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className='block font-semibold text-[#171717] mb-1'>
                        {t('producer.seriesPresetsModal.fontSizeLabel')}
                      </label>
                      <input
                        type='number'
                        min={8}
                        max={72}
                        value={fontSize}
                        onChange={(e) => setFontSize(parseInt(e.target.value, 10) || 14)}
                        className='w-full px-3 py-1.5 bg-white border border-[#E7E7E7] rounded-lg focus:outline-none focus:border-[#F97316]'
                      />
                    </div>

                    <div>
                      <label className='block font-semibold text-[#171717] mb-1'>
                        {t('producer.seriesPresetsModal.fontWeightLabel')}
                      </label>
                      <select
                        value={fontWeight}
                        onChange={(e) => setFontWeight(parseInt(e.target.value, 10) || 400)}
                        className='w-full px-3 py-1.5 bg-white border border-[#E7E7E7] rounded-lg focus:outline-none focus:border-[#F97316]'
                      >
                        <option value={400}>Regular (400)</option>
                        <option value={600}>SemiBold (600)</option>
                        <option value={700}>Bold (700)</option>
                        <option value={800}>ExtraBold (800)</option>
                      </select>
                    </div>

                    <div>
                      <label className='block font-semibold text-[#171717] mb-1'>
                        {t('producer.seriesPresetsModal.textAlignLabel')}
                      </label>
                      <select
                        value={textAlign}
                        onChange={(e) => setTextAlign(e.target.value)}
                        className='w-full px-3 py-1.5 bg-white border border-[#E7E7E7] rounded-lg focus:outline-none focus:border-[#F97316]'
                      >
                        <option value='Center'>
                          {t('producer.seriesPresetsModal.alignCenter')}
                        </option>
                        <option value='Left'>{t('producer.seriesPresetsModal.alignLeft')}</option>
                        <option value='Right'>{t('producer.seriesPresetsModal.alignRight')}</option>
                      </select>
                    </div>
                  </div>

                  <div className='flex items-center gap-2 pt-1'>
                    <input
                      type='checkbox'
                      id='isDefaultCheck'
                      checked={isDefault}
                      onChange={(e) => setIsDefault(e.target.checked)}
                      className='rounded accent-[#F97316]'
                    />
                    <label
                      htmlFor='isDefaultCheck'
                      className='text-xs text-[#171717] cursor-pointer'
                    >
                      {t('producer.seriesPresetsModal.isDefaultLabel')}
                    </label>
                  </div>

                  {/* Live Preview Box */}
                  <div className='p-3 bg-white border border-[#E7E7E7] rounded-lg space-y-1 text-center'>
                    <span className='text-xs text-[#888888] font-mono'>
                      {t('producer.seriesPresetsModal.previewLabel')}
                    </span>
                    <div
                      style={{
                        fontFamily,
                        fontSize: `${fontSize}px`,
                        fontWeight,
                        fontStyle: fontStyle.toLowerCase(),
                        textAlign: textAlign.toLowerCase() as any,
                      }}
                      className='text-[#171717] truncate'
                    >
                      {t('producer.seriesPresetsModal.previewSampleText')}
                    </div>
                  </div>

                  <div className='flex justify-end gap-2 pt-1'>
                    <button
                      type='button'
                      onClick={() => setShowAddPreset(false)}
                      className='px-3 py-1 rounded-lg border border-[#E7E7E7] bg-white text-[#555555]'
                    >
                      {t('producer.seriesPresetsModal.cancelBtn')}
                    </button>
                    <button
                      type='submit'
                      disabled={actionLoading}
                      className='px-3.5 py-1 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white font-semibold flex items-center gap-1.5'
                    >
                      {actionLoading ? (
                        <Loader2 className='w-3 h-3 animate-spin' />
                      ) : (
                        <Save className='w-3 h-3' />
                      )}
                      <span>{t('producer.seriesPresetsModal.savePresetBtn')}</span>
                    </button>
                  </div>
                </form>
              )}

              {/* Presets Grid */}
              {loadingPresets ? (
                <div className='py-8 text-center text-[#888888]'>
                  <Loader2 className='w-5 h-5 animate-spin mx-auto mb-1 text-[#F97316]' />
                  <span>{t('producer.seriesPresetsModal.loadingPresets')}</span>
                </div>
              ) : presets.length === 0 ? (
                <div className='py-8 text-center bg-[#FAF8F5] rounded-xl border border-dashed border-[#E7E7E7] text-[#888888]'>
                  {t('producer.seriesPresetsModal.emptyPresets')}
                </div>
              ) : (
                <div className='grid grid-cols-1 sm:grid-cols-2 gap-3'>
                  {presets.map((p) => (
                    <div
                      key={p.id}
                      className='p-3.5 bg-[#FAF8F5] hover:bg-white rounded-xl border border-[#E7E7E7] hover:border-[#F97316] transition-all space-y-2'
                    >
                      <div className='flex items-center justify-between'>
                        <div className='flex items-center gap-2'>
                          <span className='font-bold text-[#171717]'>{p.name}</span>
                          {p.isDefault && (
                            <span className='px-1.5 py-0.5 rounded text-xs font-mono bg-emerald-50 text-emerald-700 border border-emerald-200'>
                              DEFAULT
                            </span>
                          )}
                        </div>
                        <span className='text-xs font-mono bg-white px-2 py-0.5 rounded border border-[#E7E7E7] text-[#555555]'>
                          {p.usageType}
                        </span>
                      </div>

                      <div
                        style={{
                          fontFamily: p.fontFamily,
                          fontSize: `${Math.min(p.fontSize, 18)}px`,
                          fontWeight: p.fontWeight,
                          textAlign: p.textAlign.toLowerCase() as any,
                        }}
                        className='p-2 bg-white rounded-lg border border-[#E7E7E7] text-[#171717] truncate'
                      >
                        Sample Manga Dialogue Text
                      </div>

                      <div className='flex items-center justify-between pt-1 text-xs font-mono text-[#737373]'>
                        <span>
                          {p.fontFamily} • {p.fontSize}px • w{p.fontWeight}
                        </span>
                        <div className='flex items-center gap-1'>
                          <button
                            type='button'
                            onClick={() => handleStartEditPreset(p)}
                            className='p-1 hover:text-[#171717]'
                            title={t('producer.seriesPresetsModal.editTooltip')}
                          >
                            <Edit2 className='w-3 h-3' />
                          </button>
                          <button
                            type='button'
                            onClick={() => handleDeletePreset(p)}
                            className='p-1 hover:text-red-600'
                            title={t('producer.seriesPresetsModal.deleteTooltip')}
                          >
                            <Trash2 className='w-3 h-3' />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ═════════ TAB 2: CONSISTENCY RULES ═════════ */}
          {activeTab === 'consistency' && (
            <div className='space-y-4'>
              <div className='flex items-center justify-between'>
                <p className='text-[#737373]'>{t('producer.seriesPresetsModal.consistencyDesc')}</p>
                <button
                  onClick={() => {
                    resetRuleForm();
                    setEditingRule(null);
                    setShowAddRule(!showAddRule);
                  }}
                  className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-semibold shadow-xs cursor-pointer'
                >
                  <Plus className='w-3.5 h-3.5' />
                  <span>
                    {showAddRule
                      ? t('producer.seriesPresetsModal.closeBtn')
                      : t('producer.seriesPresetsModal.addRuleBtn')}
                  </span>
                </button>
              </div>

              {/* Add / Edit Rule Form */}
              {showAddRule && (
                <form
                  onSubmit={handleSaveRule}
                  onKeyDown={handleFormKeyDown}
                  className='p-4 bg-[#FAF8F5] border border-[#E7E7E7] rounded-xl space-y-3 animate-in fade-in duration-150'
                >
                  <div className='font-bold text-xs text-[#171717] flex items-center gap-1.5'>
                    <Sparkles className='w-3.5 h-3.5 text-[#F97316]' />
                    <span>
                      {editingRule
                        ? t('producer.seriesPresetsModal.editRuleHeading', {
                            name: editingRule.name,
                          })
                        : t('producer.seriesPresetsModal.createRuleHeading')}
                    </span>
                  </div>

                  {legacyRuleType && !normalizeRuleType(ruleType) && (
                    <div
                      role='status'
                      className='p-2.5 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg flex items-start gap-2'
                    >
                      <AlertCircle className='w-4 h-4 shrink-0 mt-0.5' />
                      <span>
                        {t('producer.seriesPresetsModal.legacyRuleTypeNotice', {
                          type: legacyRuleType,
                        })}
                      </span>
                    </div>
                  )}

                  {ruleFormError && (
                    <div
                      role='alert'
                      className='p-2.5 bg-red-50 border border-red-200 text-red-700 rounded-lg flex items-start gap-2'
                    >
                      <AlertCircle className='w-4 h-4 shrink-0 mt-0.5' />
                      <span>{ruleFormError}</span>
                    </div>
                  )}

                  <div className='grid grid-cols-1 sm:grid-cols-3 gap-3'>
                    <div>
                      <label
                        htmlFor='consistency-rule-name'
                        className='block font-semibold text-[#171717] mb-1'
                      >
                        {t('producer.seriesPresetsModal.ruleNameLabel')}
                      </label>
                      <input
                        id='consistency-rule-name'
                        type='text'
                        required
                        placeholder={t('producer.seriesPresetsModal.ruleNamePlaceholder')}
                        value={ruleName}
                        onChange={(e) => setRuleName(e.target.value)}
                        className='w-full px-3 py-1.5 bg-white border border-[#E7E7E7] rounded-lg focus:outline-none focus:border-[#F97316]'
                      />
                    </div>

                    <div>
                      <label
                        htmlFor='consistency-rule-type'
                        className='block font-semibold text-[#171717] mb-1'
                      >
                        {t('producer.seriesPresetsModal.ruleTypeLabel')}
                      </label>
                      <select
                        id='consistency-rule-type'
                        value={ruleType}
                        onChange={(e) => {
                          setRuleType(e.target.value);
                          setRuleFormError(null);
                        }}
                        className='w-full px-3 py-1.5 bg-white border border-[#E7E7E7] rounded-lg focus:outline-none focus:border-[#F97316]'
                      >
                        {legacyRuleType && (
                          <option value=''>
                            {t('producer.seriesPresetsModal.legacyRuleTypeOption', {
                              type: legacyRuleType,
                            })}
                          </option>
                        )}
                        {RULE_TYPES.map((rt) => (
                          <option key={rt} value={rt}>
                            {t(`producer.seriesPresetsModal.ruleTypes.${rt}`)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor='consistency-rule-severity'
                        className='block font-semibold text-[#171717] mb-1'
                      >
                        {t('producer.seriesPresetsModal.severityLabel')}
                      </label>
                      <select
                        id='consistency-rule-severity'
                        value={ruleSeverity}
                        onChange={(e) => setRuleSeverity(e.target.value)}
                        className='w-full px-3 py-1.5 bg-white border border-[#E7E7E7] rounded-lg focus:outline-none focus:border-[#F97316]'
                      >
                        {SEVERITIES.map((s) => (
                          <option key={s} value={s}>
                            {t(`producer.seriesPresetsModal.severities.${s}`)}
                          </option>
                        ))}
                      </select>
                      <p className='text-[11px] text-[#737373] mt-1'>
                        {t('producer.seriesPresetsModal.severityErrorNote')}
                      </p>
                    </div>
                  </div>

                  {/* Type-specific Configuration Fields */}
                  {ruleType === 'BannedPattern' && (
                    <div>
                      <label
                        htmlFor='consistency-rule-pattern'
                        className='block font-semibold text-[#171717] mb-1'
                      >
                        {t('producer.seriesPresetsModal.patternLabel')}
                      </label>
                      <input
                        id='consistency-rule-pattern'
                        type='text'
                        placeholder={t('producer.seriesPresetsModal.patternPlaceholder')}
                        value={rulePattern}
                        onChange={(e) => {
                          setRulePattern(e.target.value);
                          setRuleFormError(null);
                        }}
                        className='w-full px-3 py-1.5 bg-white border border-[#E7E7E7] rounded-lg font-mono focus:outline-none focus:border-[#F97316]'
                      />
                      <p className='text-[11px] text-[#737373] mt-1'>
                        {t('producer.seriesPresetsModal.patternHint')}
                      </p>
                    </div>
                  )}

                  {ruleType === 'DialogueOverflow' && (
                    <div className='max-w-xs'>
                      <label
                        htmlFor='consistency-rule-max-chars'
                        className='block font-semibold text-[#171717] mb-1'
                      >
                        {t('producer.seriesPresetsModal.maxCharsLabel')}
                      </label>
                      <input
                        id='consistency-rule-max-chars'
                        type='number'
                        min={1}
                        step={1}
                        placeholder={t('producer.seriesPresetsModal.maxCharsPlaceholder')}
                        value={ruleMaxChars}
                        onChange={(e) => {
                          setRuleMaxChars(e.target.value);
                          setRuleFormError(null);
                        }}
                        className='w-full px-3 py-1.5 bg-white border border-[#E7E7E7] rounded-lg focus:outline-none focus:border-[#F97316]'
                      />
                    </div>
                  )}

                  {ruleType === 'CharacterDeath' && (
                    <div className='grid grid-cols-1 sm:grid-cols-3 gap-3'>
                      <div>
                        <label
                          htmlFor='consistency-rule-character'
                          className='block font-semibold text-[#171717] mb-1'
                        >
                          {t('producer.seriesPresetsModal.characterLabel')}
                        </label>
                        <select
                          id='consistency-rule-character'
                          value={ruleCharacterId}
                          onChange={(e) => {
                            setRuleCharacterId(e.target.value);
                            setRuleFormError(null);
                          }}
                          className='w-full px-3 py-1.5 bg-white border border-[#E7E7E7] rounded-lg focus:outline-none focus:border-[#F97316]'
                        >
                          <option value=''>
                            {characterEntries.length === 0
                              ? t('producer.seriesPresetsModal.characterEmpty')
                              : t('producer.seriesPresetsModal.characterPlaceholder')}
                          </option>
                          {characterEntries.map((entry) => (
                            <option key={entry.id} value={entry.id}>
                              {entry.name}
                            </option>
                          ))}
                          {ruleCharacterId &&
                            !characterEntries.some((entry) => entry.id === ruleCharacterId) && (
                              <option value={ruleCharacterId}>{ruleCharacterId}</option>
                            )}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor='consistency-rule-dies-chapter'
                          className='block font-semibold text-[#171717] mb-1'
                        >
                          {t('producer.seriesPresetsModal.diesAtChapterLabel')}
                        </label>
                        <input
                          id='consistency-rule-dies-chapter'
                          type='number'
                          min={1}
                          step='any'
                          placeholder={t('producer.seriesPresetsModal.diesAtChapterPlaceholder')}
                          value={ruleDiesAtChapter}
                          onChange={(e) => {
                            setRuleDiesAtChapter(e.target.value);
                            setRuleFormError(null);
                          }}
                          className='w-full px-3 py-1.5 bg-white border border-[#E7E7E7] rounded-lg focus:outline-none focus:border-[#F97316]'
                        />
                      </div>

                      <div>
                        <label
                          htmlFor='consistency-rule-revives-chapter'
                          className='block font-semibold text-[#171717] mb-1'
                        >
                          {t('producer.seriesPresetsModal.revivesAtChapterLabel')}
                        </label>
                        <input
                          id='consistency-rule-revives-chapter'
                          type='number'
                          min={1}
                          step='any'
                          placeholder={t('producer.seriesPresetsModal.revivesAtChapterPlaceholder')}
                          value={ruleRevivesAtChapter}
                          onChange={(e) => {
                            setRuleRevivesAtChapter(e.target.value);
                            setRuleFormError(null);
                          }}
                          className='w-full px-3 py-1.5 bg-white border border-[#E7E7E7] rounded-lg focus:outline-none focus:border-[#F97316]'
                        />
                      </div>
                    </div>
                  )}

                  {ruleType === 'PropAvailability' && (
                    <div className='grid grid-cols-1 sm:grid-cols-2 gap-3'>
                      <div>
                        <label
                          htmlFor='consistency-rule-bible-entry'
                          className='block font-semibold text-[#171717] mb-1'
                        >
                          {t('producer.seriesPresetsModal.bibleEntryLabel')}
                        </label>
                        <select
                          id='consistency-rule-bible-entry'
                          value={ruleEntryId}
                          onChange={(e) => {
                            setRuleEntryId(e.target.value);
                            setRuleFormError(null);
                          }}
                          className='w-full px-3 py-1.5 bg-white border border-[#E7E7E7] rounded-lg focus:outline-none focus:border-[#F97316]'
                        >
                          <option value=''>
                            {bibleEntries.length === 0
                              ? t('producer.seriesPresetsModal.bibleEntryEmpty')
                              : t('producer.seriesPresetsModal.bibleEntryPlaceholder')}
                          </option>
                          {bibleEntries.map((entry) => (
                            <option key={entry.id} value={entry.id}>
                              {entry.name} ({String(entry.category)})
                            </option>
                          ))}
                          {ruleEntryId &&
                            !bibleEntries.some((entry) => entry.id === ruleEntryId) && (
                              <option value={ruleEntryId}>{ruleEntryId}</option>
                            )}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor='consistency-rule-not-before'
                          className='block font-semibold text-[#171717] mb-1'
                        >
                          {t('producer.seriesPresetsModal.notBeforeChapterLabel')}
                        </label>
                        <input
                          id='consistency-rule-not-before'
                          type='number'
                          min={1}
                          step='any'
                          placeholder={t('producer.seriesPresetsModal.notBeforeChapterPlaceholder')}
                          value={ruleNotBeforeChapter}
                          onChange={(e) => {
                            setRuleNotBeforeChapter(e.target.value);
                            setRuleFormError(null);
                          }}
                          className='w-full px-3 py-1.5 bg-white border border-[#E7E7E7] rounded-lg focus:outline-none focus:border-[#F97316]'
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor='consistency-rule-description'
                      className='block font-semibold text-[#171717] mb-1'
                    >
                      {t('producer.seriesPresetsModal.ruleDescLabel')}
                    </label>
                    <textarea
                      id='consistency-rule-description'
                      rows={2}
                      placeholder={t('producer.seriesPresetsModal.ruleDescPlaceholder')}
                      value={ruleDescription}
                      onChange={(e) => setRuleDescription(e.target.value)}
                      className='w-full px-3 py-1.5 bg-white border border-[#E7E7E7] rounded-lg focus:outline-none focus:border-[#F97316]'
                    />
                  </div>

                  <div className='flex items-center gap-2 pt-1'>
                    <input
                      type='checkbox'
                      id='ruleEnabledCheck'
                      checked={ruleIsEnabled}
                      onChange={(e) => setRuleIsEnabled(e.target.checked)}
                      className='rounded accent-[#F97316]'
                    />
                    <label
                      htmlFor='ruleEnabledCheck'
                      className='text-xs text-[#171717] cursor-pointer'
                    >
                      {t('producer.seriesPresetsModal.ruleEnabledLabel')}
                    </label>
                  </div>

                  <div className='flex justify-end gap-2 pt-1'>
                    <button
                      type='button'
                      onClick={() => {
                        setShowAddRule(false);
                        setRuleFormError(null);
                      }}
                      className='px-3 py-1 rounded-lg border border-[#E7E7E7] bg-white text-[#555555]'
                    >
                      {t('producer.seriesPresetsModal.cancelBtn')}
                    </button>
                    <button
                      type='submit'
                      disabled={actionLoading}
                      className='px-3.5 py-1 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white font-semibold flex items-center gap-1.5'
                    >
                      {actionLoading ? (
                        <Loader2 className='w-3 h-3 animate-spin' />
                      ) : (
                        <Save className='w-3 h-3' />
                      )}
                      <span>{t('producer.seriesPresetsModal.saveRuleBtn')}</span>
                    </button>
                  </div>
                </form>
              )}

              {/* Rules List */}
              {loadingRules ? (
                <div className='py-8 text-center text-[#888888]'>
                  <Loader2 className='w-5 h-5 animate-spin mx-auto mb-1 text-[#F97316]' />
                  <span>{t('producer.seriesPresetsModal.loadingRules')}</span>
                </div>
              ) : rules.length === 0 ? (
                <div className='py-8 text-center bg-[#FAF8F5] rounded-xl border border-dashed border-[#E7E7E7] text-[#888888]'>
                  {t('producer.seriesPresetsModal.emptyRules')}
                </div>
              ) : (
                <div className='space-y-2.5'>
                  {rules.map((r) => {
                    const normalizedType = normalizeRuleType(r.ruleType);
                    const configSummary = formatRuleConfigSummary(r);
                    return (
                      <div
                        key={r.id}
                        className='p-3.5 bg-[#FAF8F5] hover:bg-white rounded-xl border border-[#E7E7E7] transition-all flex items-start justify-between gap-3'
                      >
                        <div className='space-y-1 flex-1'>
                          <div className='flex items-center flex-wrap gap-2'>
                            <span className='font-bold text-[#171717]'>{r.name}</span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-xs font-mono font-bold ${
                                r.severity === 'Error'
                                  ? 'bg-red-50 text-red-700 border border-red-200'
                                  : r.severity === 'Warning'
                                    ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                    : 'bg-blue-50 text-blue-700 border border-blue-200'
                              }`}
                            >
                              {SEVERITIES.includes(r.severity as any)
                                ? t(`producer.seriesPresetsModal.severities.${r.severity}`)
                                : r.severity}
                            </span>
                            {normalizedType ? (
                              <span className='text-xs font-mono bg-white px-2 py-0.5 rounded border border-[#E7E7E7] text-[#555555]'>
                                {t(`producer.seriesPresetsModal.ruleTypes.${normalizedType}`)}
                              </span>
                            ) : (
                              <span className='text-xs font-mono bg-amber-50 px-2 py-0.5 rounded border border-amber-200 text-amber-800'>
                                {t('producer.seriesPresetsModal.legacyRuleTypeBadge')} ({r.ruleType}
                                )
                              </span>
                            )}
                          </div>
                          {configSummary && (
                            <p className='text-[11px] font-mono text-[#737373]'>{configSummary}</p>
                          )}
                          <p className='text-xs text-[#555555] leading-relaxed'>
                            {r.description || t('producer.seriesPresetsModal.noDescription')}
                          </p>
                        </div>

                        <div className='flex items-center gap-2 shrink-0'>
                          <button
                            type='button'
                            onClick={() => handleToggleRuleStatus(r)}
                            className='p-1 text-[#888888] hover:text-[#171717]'
                            title={
                              r.isEnabled
                                ? t('producer.seriesPresetsModal.toggleDisableTooltip')
                                : t('producer.seriesPresetsModal.toggleEnableTooltip')
                            }
                          >
                            {r.isEnabled ? (
                              <ToggleRight className='w-6 h-6 text-[#10B981]' />
                            ) : (
                              <ToggleLeft className='w-6 h-6 text-[#888888]' />
                            )}
                          </button>
                          <button
                            type='button'
                            aria-label={t('producer.seriesPresetsModal.editTooltip')}
                            onClick={() => handleStartEditRule(r)}
                            className='p-1.5 rounded-lg hover:bg-white border border-transparent hover:border-[#E7E7E7] text-[#555555]'
                          >
                            <Edit2 className='w-3.5 h-3.5' />
                          </button>
                          <button
                            type='button'
                            aria-label={t('producer.seriesPresetsModal.deleteTooltip')}
                            onClick={() => handleDeleteRule(r)}
                            className='p-1.5 rounded-lg hover:bg-red-50 text-[#888888] hover:text-red-600'
                          >
                            <Trash2 className='w-3.5 h-3.5' />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className='p-4 bg-[#FAF8F5] border-t border-[#E7E7E7] rounded-b-2xl flex justify-end'>
          <button
            type='button'
            onClick={onClose}
            className='px-4 py-2 bg-[#171717] hover:bg-black text-white font-semibold rounded-lg text-xs'
          >
            {t('producer.seriesPresetsModal.closeBtn')}
          </button>
        </div>
      </div>
    </Modal>
  );
};
