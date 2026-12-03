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
  UpdateTypographyPresetRequest,
  ConsistencyRuleDto,
  CreateConsistencyRuleRequest,
  UpdateConsistencyRuleRequest,
} from '@/services/series.service';
import { useConfirm } from '@/shared/context/ConfirmContext';
import { Modal } from '@/shared/ui';
import { useTranslation } from '@/lib/i18n';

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
const RULE_TYPES = ['Character', 'Terminology', 'ReadingOrder', 'Style', 'FactCheck'];
const SEVERITIES = ['Warning', 'Error', 'Info'];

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
  const [showAddRule, setShowAddRule] = useState(false);
  const [editingRule, setEditingRule] = useState<ConsistencyRuleDto | null>(null);

  // Consistency Form State
  const [ruleName, setRuleName] = useState('');
  const [ruleType, setRuleType] = useState('Character');
  const [ruleDescription, setRuleDescription] = useState('');
  const [ruleSeverity, setRuleSeverity] = useState('Warning');
  const [rulePattern, setRulePattern] = useState('');
  const [ruleIsEnabled, setRuleIsEnabled] = useState(true);

  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  // Fetch Consistency Rules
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

  useEffect(() => {
    if (isOpen) {
      if (activeTab === 'typography') fetchPresets();
      if (activeTab === 'consistency') fetchRules();
    }
  }, [isOpen, activeTab, fetchPresets, fetchRules]);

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
  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleName.trim()) return;
    setActionLoading(true);
    try {
      const payload: CreateConsistencyRuleRequest = {
        name: ruleName.trim(),
        ruleType,
        description: ruleDescription.trim() || undefined,
        severity: ruleSeverity,
        pattern: rulePattern.trim() || undefined,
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
      onShowToast?.(t('producer.seriesPresetsModal.ruleErrorTitle'), err.message);
    } finally {
      setActionLoading(false);
    }
  };

  const handleToggleRuleStatus = async (r: ConsistencyRuleDto) => {
    try {
      await seriesService.updateConsistencyRule(seriesId, r.id, {
        name: r.name,
        ruleType: r.ruleType,
        description: r.description || undefined,
        severity: r.severity,
        pattern: r.pattern || undefined,
        isEnabled: !r.isEnabled,
      });
      await fetchRules();
    } catch (err: any) {
      onShowToast?.(t('producer.seriesPresetsModal.genericErrorTitle'), err.message);
    }
  };

  const handleStartEditRule = (r: ConsistencyRuleDto) => {
    setEditingRule(r);
    setRuleName(r.name);
    setRuleType(r.ruleType);
    setRuleDescription(r.description || '');
    setRuleSeverity(r.severity);
    setRulePattern(r.pattern || '');
    setRuleIsEnabled(r.isEnabled);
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
    setRuleType('Character');
    setRuleDescription('');
    setRuleSeverity('Warning');
    setRulePattern('');
    setRuleIsEnabled(true);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size='lg'
      title={t('producer.seriesPresetsModal.modalTitle', { seriesTitle })}
      closeLabel={t('producer.seriesPresetsModal.closeLabel')}
    >
      <div className='bg-studio-paper-pure border border-studio-line-soft rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl animate-in fade-in zoom-in-95 duration-150'>
        {/* Header */}
        <div className='p-5 border-b border-studio-line-soft flex items-center justify-between bg-studio-paper-warm rounded-t-2xl'>
          <div className='flex items-center gap-3'>
            <div className='w-9 h-9 rounded-xl bg-studio-accent-soft border border-studio-accent-border flex items-center justify-center text-[#F97316] shadow-2xs'>
              <Sliders className='w-5 h-5' />
            </div>
            <div>
              <div className='flex items-center gap-2'>
                <span className='px-2 py-0.5 rounded bg-[#171717] text-white font-mono text-xs font-bold'>
                  NFR-08 // PRESETS &amp; RULES
                </span>
                <span className='text-xs text-studio-ink-subtle font-mono'>
                  Lettering &amp; Consistency
                </span>
              </div>
              <h2 className='text-base font-bold text-studio-ink mt-0.5'>
                {t('producer.seriesPresetsModal.modalTitle', { seriesTitle })}
              </h2>
            </div>
          </div>

          <button
            onClick={onClose}
            className='w-8 h-8 rounded-lg hover:bg-studio-paper-pure border border-transparent hover:border-studio-line-soft flex items-center justify-center text-studio-ink-subtle hover:text-studio-ink transition-all cursor-pointer'
          >
            <X className='w-4 h-4' />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className='flex border-b border-studio-line-soft bg-studio-paper-warm px-6 text-xs font-semibold'>
          <button
            onClick={() => setActiveTab('typography')}
            className={`py-3 px-4 border-b-2 transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === 'typography'
                ? 'border-studio-accent text-studio-accent'
                : 'border-transparent text-studio-ink-subtle hover:text-studio-ink'
            }`}
          >
            <Type className='w-4 h-4' />
            <span>Typography Presets ({presets.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('consistency')}
            className={`py-3 px-4 border-b-2 transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === 'consistency'
                ? 'border-studio-accent text-studio-accent'
                : 'border-transparent text-studio-ink-subtle hover:text-studio-ink'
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
                <p className='text-studio-ink-subtle'>
                  {t('producer.seriesPresetsModal.typographyDesc')}
                </p>
                <button
                  onClick={() => {
                    resetPresetForm();
                    setEditingPreset(null);
                    setShowAddPreset(!showAddPreset);
                  }}
                  className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-studio-accent hover:bg-studio-accent-hover text-studio-accent-ink text-xs font-semibold shadow-xs cursor-pointer'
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
                  className='p-4 bg-studio-paper-warm border border-studio-line-soft rounded-xl space-y-3 animate-in fade-in duration-150'
                >
                  <div className='font-bold text-xs text-studio-ink flex items-center gap-1.5'>
                    <Sparkles className='w-3.5 h-3.5 text-studio-accent' />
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
                      <label className='block font-semibold text-studio-ink mb-1'>
                        {t('producer.seriesPresetsModal.presetNameLabel')}
                      </label>
                      <input
                        type='text'
                        required
                        placeholder={t('producer.seriesPresetsModal.presetNamePlaceholder')}
                        value={presetName}
                        onChange={(e) => setPresetName(e.target.value)}
                        className='w-full px-3 py-1.5 bg-studio-paper-pure border border-studio-line-soft rounded-lg focus:outline-none focus:border-studio-accent'
                      />
                    </div>

                    <div>
                      <label className='block font-semibold text-studio-ink mb-1'>
                        Font Family
                      </label>
                      <select
                        value={fontFamily}
                        onChange={(e) => setFontFamily(e.target.value)}
                        className='w-full px-3 py-1.5 bg-studio-paper-pure border border-studio-line-soft rounded-lg focus:outline-none focus:border-studio-accent'
                      >
                        {COMMON_FONTS.map((f) => (
                          <option key={f} value={f}>
                            {f}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className='block font-semibold text-studio-ink mb-1'>
                        {t('producer.seriesPresetsModal.usageTypeLabel')}
                      </label>
                      <select
                        value={usageType}
                        onChange={(e) => setUsageType(e.target.value)}
                        className='w-full px-3 py-1.5 bg-studio-paper-pure border border-studio-line-soft rounded-lg focus:outline-none focus:border-studio-accent'
                      >
                        {USAGE_TYPES.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className='block font-semibold text-studio-ink mb-1'>
                        {t('producer.seriesPresetsModal.fontSizeLabel')}
                      </label>
                      <input
                        type='number'
                        min={8}
                        max={72}
                        value={fontSize}
                        onChange={(e) => setFontSize(parseInt(e.target.value, 10) || 14)}
                        className='w-full px-3 py-1.5 bg-studio-paper-pure border border-studio-line-soft rounded-lg focus:outline-none focus:border-studio-accent'
                      />
                    </div>

                    <div>
                      <label className='block font-semibold text-studio-ink mb-1'>
                        {t('producer.seriesPresetsModal.fontWeightLabel')}
                      </label>
                      <select
                        value={fontWeight}
                        onChange={(e) => setFontWeight(parseInt(e.target.value, 10) || 400)}
                        className='w-full px-3 py-1.5 bg-studio-paper-pure border border-studio-line-soft rounded-lg focus:outline-none focus:border-studio-accent'
                      >
                        <option value={400}>Regular (400)</option>
                        <option value={600}>SemiBold (600)</option>
                        <option value={700}>Bold (700)</option>
                        <option value={800}>ExtraBold (800)</option>
                      </select>
                    </div>

                    <div>
                      <label className='block font-semibold text-studio-ink mb-1'>
                        {t('producer.seriesPresetsModal.textAlignLabel')}
                      </label>
                      <select
                        value={textAlign}
                        onChange={(e) => setTextAlign(e.target.value)}
                        className='w-full px-3 py-1.5 bg-studio-paper-pure border border-studio-line-soft rounded-lg focus:outline-none focus:border-studio-accent'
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
                      className='text-xs text-studio-ink cursor-pointer'
                    >
                      {t('producer.seriesPresetsModal.isDefaultLabel')}
                    </label>
                  </div>

                  {/* Live Preview Box */}
                  <div className='p-3 bg-studio-paper-pure border border-studio-line-soft rounded-lg space-y-1 text-center'>
                    <span className='text-xs text-studio-ink-subtle font-mono'>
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
                      className='text-studio-ink truncate'
                    >
                      {t('producer.seriesPresetsModal.previewSampleText')}
                    </div>
                  </div>

                  <div className='flex justify-end gap-2 pt-1'>
                    <button
                      type='button'
                      onClick={() => setShowAddPreset(false)}
                      className='px-3 py-1 rounded-lg border border-studio-line-soft bg-studio-paper-pure text-studio-ink-muted'
                    >
                      {t('producer.seriesPresetsModal.cancelBtn')}
                    </button>
                    <button
                      type='submit'
                      disabled={actionLoading}
                      className='px-3.5 py-1 rounded-lg bg-studio-accent hover:bg-studio-accent-hover text-studio-accent-ink font-semibold flex items-center gap-1.5'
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
                <div className='py-8 text-center text-studio-ink-subtle'>
                  <Loader2 className='w-5 h-5 animate-spin mx-auto mb-1 text-studio-accent' />
                  <span>{t('producer.seriesPresetsModal.loadingPresets')}</span>
                </div>
              ) : presets.length === 0 ? (
                <div className='py-8 text-center bg-studio-paper-warm rounded-xl border border-dashed border-studio-line-soft text-[#888888]'>
                  {t('producer.seriesPresetsModal.emptyPresets')}
                </div>
              ) : (
                <div className='grid grid-cols-1 sm:grid-cols-2 gap-3'>
                  {presets.map((p) => (
                    <div
                      key={p.id}
                      className='p-3.5 bg-studio-paper-warm hover:bg-studio-paper-pure rounded-xl border border-studio-line-soft hover:border-studio-accent transition-all space-y-2'
                    >
                      <div className='flex items-center justify-between'>
                        <div className='flex items-center gap-2'>
                          <span className='font-bold text-studio-ink'>{p.name}</span>
                          {p.isDefault && (
                            <span className='px-1.5 py-0.5 rounded text-xs font-mono bg-emerald-50 text-emerald-700 border border-emerald-200'>
                              DEFAULT
                            </span>
                          )}
                        </div>
                        <span className='text-xs font-mono bg-studio-paper-pure px-2 py-0.5 rounded border border-studio-line-soft text-studio-ink-muted'>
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
                        className='p-2 bg-studio-paper-pure rounded-lg border border-studio-line-soft text-studio-ink truncate'
                      >
                        Sample Manga Dialogue Text
                      </div>

                      <div className='flex items-center justify-between pt-1 text-xs font-mono text-studio-ink-subtle'>
                        <span>
                          {p.fontFamily} • {p.fontSize}px • w{p.fontWeight}
                        </span>
                        <div className='flex items-center gap-1'>
                          <button
                            type='button'
                            onClick={() => handleStartEditPreset(p)}
                            className='p-1 hover:text-studio-ink'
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
                <p className='text-studio-ink-subtle'>
                  {t('producer.seriesPresetsModal.consistencyDesc')}
                </p>
                <button
                  onClick={() => {
                    resetRuleForm();
                    setEditingRule(null);
                    setShowAddRule(!showAddRule);
                  }}
                  className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-studio-accent hover:bg-studio-accent-hover text-studio-accent-ink text-xs font-semibold shadow-xs cursor-pointer'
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
                  className='p-4 bg-studio-paper-warm border border-studio-line-soft rounded-xl space-y-3 animate-in fade-in duration-150'
                >
                  <div className='font-bold text-xs text-studio-ink flex items-center gap-1.5'>
                    <Sparkles className='w-3.5 h-3.5 text-studio-accent' />
                    <span>
                      {editingRule
                        ? t('producer.seriesPresetsModal.editRuleHeading', {
                            name: editingRule.name,
                          })
                        : t('producer.seriesPresetsModal.createRuleHeading')}
                    </span>
                  </div>

                  <div className='grid grid-cols-1 sm:grid-cols-3 gap-3'>
                    <div>
                      <label className='block font-semibold text-studio-ink mb-1'>
                        {t('producer.seriesPresetsModal.ruleNameLabel')}
                      </label>
                      <input
                        type='text'
                        required
                        placeholder={t('producer.seriesPresetsModal.ruleNamePlaceholder')}
                        value={ruleName}
                        onChange={(e) => setRuleName(e.target.value)}
                        className='w-full px-3 py-1.5 bg-studio-paper-pure border border-studio-line-soft rounded-lg focus:outline-none focus:border-studio-accent'
                      />
                    </div>

                    <div>
                      <label className='block font-semibold text-studio-ink mb-1'>
                        {t('producer.seriesPresetsModal.ruleTypeLabel')}
                      </label>
                      <select
                        value={ruleType}
                        onChange={(e) => setRuleType(e.target.value)}
                        className='w-full px-3 py-1.5 bg-studio-paper-pure border border-studio-line-soft rounded-lg focus:outline-none focus:border-studio-accent'
                      >
                        {RULE_TYPES.map((rt) => (
                          <option key={rt} value={rt}>
                            {rt}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className='block font-semibold text-studio-ink mb-1'>
                        {t('producer.seriesPresetsModal.severityLabel')}
                      </label>
                      <select
                        value={ruleSeverity}
                        onChange={(e) => setRuleSeverity(e.target.value)}
                        className='w-full px-3 py-1.5 bg-studio-paper-pure border border-studio-line-soft rounded-lg focus:outline-none focus:border-studio-accent'
                      >
                        {SEVERITIES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className='block font-semibold text-studio-ink mb-1'>
                      {t('producer.seriesPresetsModal.ruleDescLabel')}
                    </label>
                    <textarea
                      rows={2}
                      placeholder={t('producer.seriesPresetsModal.ruleDescPlaceholder')}
                      value={ruleDescription}
                      onChange={(e) => setRuleDescription(e.target.value)}
                      className='w-full px-3 py-1.5 bg-studio-paper-pure border border-studio-line-soft rounded-lg focus:outline-none focus:border-studio-accent'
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
                      className='text-xs text-studio-ink cursor-pointer'
                    >
                      {t('producer.seriesPresetsModal.ruleEnabledLabel')}
                    </label>
                  </div>

                  <div className='flex justify-end gap-2 pt-1'>
                    <button
                      type='button'
                      onClick={() => setShowAddRule(false)}
                      className='px-3 py-1 rounded-lg border border-studio-line-soft bg-studio-paper-pure text-studio-ink-muted'
                    >
                      {t('producer.seriesPresetsModal.cancelBtn')}
                    </button>
                    <button
                      type='submit'
                      disabled={actionLoading}
                      className='px-3.5 py-1 rounded-lg bg-studio-accent hover:bg-studio-accent-hover text-studio-accent-ink font-semibold flex items-center gap-1.5'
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
                <div className='py-8 text-center text-studio-ink-subtle'>
                  <Loader2 className='w-5 h-5 animate-spin mx-auto mb-1 text-studio-accent' />
                  <span>{t('producer.seriesPresetsModal.loadingRules')}</span>
                </div>
              ) : rules.length === 0 ? (
                <div className='py-8 text-center bg-studio-paper-warm rounded-xl border border-dashed border-studio-line-soft text-[#888888]'>
                  {t('producer.seriesPresetsModal.emptyRules')}
                </div>
              ) : (
                <div className='space-y-2.5'>
                  {rules.map((r) => (
                    <div
                      key={r.id}
                      className='p-3.5 bg-studio-paper-warm hover:bg-studio-paper-pure rounded-xl border border-studio-line-soft transition-all flex items-start justify-between gap-3'
                    >
                      <div className='space-y-1 flex-1'>
                        <div className='flex items-center gap-2'>
                          <span className='font-bold text-studio-ink'>{r.name}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-xs font-mono font-bold ${
                              r.severity === 'Error'
                                ? 'bg-red-50 text-red-700 border border-red-200'
                                : r.severity === 'Warning'
                                  ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                  : 'bg-blue-50 text-blue-700 border border-blue-200'
                            }`}
                          >
                            {r.severity}
                          </span>
                          <span className='text-xs font-mono bg-studio-paper-pure px-2 py-0.5 rounded border border-studio-line-soft text-studio-ink-muted'>
                            {r.ruleType}
                          </span>
                        </div>
                        <p className='text-xs text-studio-ink-muted leading-relaxed'>
                          {r.description || t('producer.seriesPresetsModal.noDescription')}
                        </p>
                      </div>

                      <div className='flex items-center gap-2 shrink-0'>
                        <button
                          type='button'
                          onClick={() => handleToggleRuleStatus(r)}
                          className='p-1 text-studio-ink-subtle hover:text-studio-ink'
                          title={
                            r.isEnabled
                              ? t('producer.seriesPresetsModal.toggleDisableTooltip')
                              : t('producer.seriesPresetsModal.toggleEnableTooltip')
                          }
                        >
                          {r.isEnabled ? (
                            <ToggleRight className='w-6 h-6 text-[#10B981]' />
                          ) : (
                            <ToggleLeft className='w-6 h-6 text-studio-ink-subtle' />
                          )}
                        </button>
                        <button
                          type='button'
                          onClick={() => handleStartEditRule(r)}
                          className='p-1.5 rounded-lg hover:bg-studio-paper-pure border border-transparent hover:border-studio-line-soft text-studio-ink-muted'
                        >
                          <Edit2 className='w-3.5 h-3.5' />
                        </button>
                        <button
                          type='button'
                          onClick={() => handleDeleteRule(r)}
                          className='p-1.5 rounded-lg hover:bg-red-50 text-studio-ink-subtle hover:text-red-600'
                        >
                          <Trash2 className='w-3.5 h-3.5' />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className='p-4 bg-studio-paper-warm border-t border-studio-line-soft rounded-b-2xl flex justify-end'>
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
