import React from 'react';
import { useTranslation } from '@/lib/i18n';
import {
  SPEC_SCHEMA,
  SpecCategory,
  getFieldLabel,
  getFieldPlaceholder,
  getGroupTitle,
} from './bibleSpec';

export interface SpecFieldsEditorProps {
  category: SpecCategory;
  values: Record<string, string>;
  readOnly?: boolean;
  onChange?: (key: string, value: string) => void;
}

export const SpecFieldsEditor: React.FC<SpecFieldsEditorProps> = ({
  category,
  values,
  readOnly = false,
  onChange,
}) => {
  const { t } = useTranslation();
  return (
    <div className='space-y-3' data-testid='spec-fields-editor'>
      {SPEC_SCHEMA[category].map((group) => {
        const visibleFields = group.fields.filter(
          (field) => !readOnly || Boolean(values[field.key]?.trim()),
        );
        if (readOnly && visibleFields.length === 0) return null;

        return (
          <fieldset
            key={group.key}
            className='p-3 bg-studio-hover border border-studio-line-soft rounded-xl space-y-2'
          >
            <legend className='px-1 text-xs font-semibold uppercase tracking-wider text-studio-ink-subtle'>
              {getGroupTitle(group.key, t)}
            </legend>
            <div className='grid grid-cols-1 sm:grid-cols-2 gap-3'>
              {visibleFields.map((field) => {
                const id = `spec-${field.key}`;
                const value = values[field.key] ?? '';
                return (
                  <div key={field.key} className={field.multiline ? 'sm:col-span-2' : undefined}>
                    <label
                      htmlFor={id}
                      className='block text-xs font-semibold text-studio-ink-muted mb-1'
                    >
                      {getFieldLabel(field, t)}
                    </label>
                    {readOnly ? (
                      <p id={id} className='text-sm text-studio-ink whitespace-pre-line'>
                        {value}
                      </p>
                    ) : field.multiline ? (
                      <textarea
                        id={id}
                        rows={8}
                        value={value}
                        placeholder={getFieldPlaceholder(field, t)}
                        onChange={(e) => onChange?.(field.key, e.target.value)}
                        className='w-full min-h-44 max-h-96 px-3 py-2 bg-studio-paper-pure border border-studio-line rounded-lg text-sm leading-relaxed text-studio-ink focus:outline-none focus:border-studio-accent resize-y [field-sizing:content]'
                      />
                    ) : (
                      <input
                        id={id}
                        type='text'
                        value={value}
                        placeholder={getFieldPlaceholder(field, t)}
                        onChange={(e) => onChange?.(field.key, e.target.value)}
                        className='w-full px-3 py-1.5 bg-studio-paper-pure border border-studio-line rounded-lg text-sm text-studio-ink focus:outline-none focus:border-studio-accent'
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </fieldset>
        );
      })}
    </div>
  );
};
