import React, { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound } from 'lucide-react';
import {
  adminService,
  type AdminEmailTemplateDto,
  type EmailTemplateContent,
} from '@/services/admin.service';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { useDebounce } from '@/hooks/common/useDebounce';
import { Badge, Button, Card, Field } from '@/shared/ui';
import { adminFieldClass, adminFocusRing } from '../components/adminUiStyles';

const QUERY_KEY = ['adminEmailTemplates'];
const PLACEHOLDER_RE = /\{\{\s*([a-zA-Z]+)\s*\}\}/g;

type Field = keyof EmailTemplateContent;
const FIELDS: { key: Field; multiline: boolean; required: boolean }[] = [
  { key: 'subject', multiline: false, required: true },
  { key: 'greeting', multiline: false, required: true },
  { key: 'intro', multiline: true, required: true },
  { key: 'note', multiline: true, required: false },
  { key: 'signature', multiline: true, required: false },
];

const unknownPlaceholders = (content: EmailTemplateContent, allowed: string[]) => [
  ...new Set(
    Object.values(content)
      .flatMap((text) => [...text.matchAll(PLACEHOLDER_RE)].map((m) => m[1]))
      .filter((name) => !allowed.includes(name)),
  ),
];

const fieldErrors = (content: EmailTemplateContent, allowed: string[]) => ({
  subject: !content.subject.trim() ? 'required' : /[\r\n]/.test(content.subject) ? 'subject' : null,
  greeting: content.greeting.trim() ? null : 'required',
  intro: content.intro.trim() ? null : 'required',
  unknown: unknownPlaceholders(content, allowed),
});

/**
 * Admin sửa lời lẽ email hệ thống bằng các ô chữ thường. Bố cục và ô mã OTP do Backend dựng nên Admin không làm mất mã;
 * thông tin như tên người nhận được chèn bằng nút. Xem trước lấy từ Backend (đúng email sẽ gửi), hiển thị trong iframe
 * sandbox không chạy script.
 */
export const EmailTemplatesCard: React.FC<{
  onSaved: (message: string) => void;
  onError: (message: string) => void;
}> = ({ onSaved, onError }) => {
  const { t, lang } = useTranslation();
  const queryClient = useQueryClient();
  const dateTime = useMemo(
    () => new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' }),
    [lang],
  );
  const inputs = useRef<Partial<Record<Field, HTMLInputElement | HTMLTextAreaElement | null>>>({});
  const lastField = useRef<Field>('intro');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, EmailTemplateContent>>({});
  const [touched, setTouched] = useState(false);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: adminService.getEmailTemplates,
  });

  const template: AdminEmailTemplateDto | undefined =
    data?.find((x) => x.key === selectedKey) ?? data?.[0];
  const draft: EmailTemplateContent | undefined = template
    ? (drafts[template.key] ?? template.content)
    : undefined;
  const errors = template && draft ? fieldErrors(draft, template.placeholders) : null;
  const valid =
    !!errors && !errors.subject && !errors.greeting && !errors.intro && !errors.unknown.length;

  const debounced = useDebounce(draft, 400);
  const debouncedValid =
    !!template &&
    !!debounced &&
    (() => {
      const e = fieldErrors(debounced, template.placeholders);
      return !e.subject && !e.greeting && !e.intro && !e.unknown.length;
    })();
  const preview = useQuery({
    queryKey: ['adminEmailTemplatePreview', template?.key, debounced],
    queryFn: () => adminService.previewEmailTemplate(template!.key, debounced!),
    enabled: debouncedValid,
    placeholderData: (previous) => previous,
    retry: false,
  });

  const save = useMutation({
    mutationFn: (input: { key: string; content: EmailTemplateContent }) =>
      adminService.updateEmailTemplate(input.key, input.content),
    onSuccess: (next) => {
      queryClient.setQueryData<AdminEmailTemplateDto[]>(QUERY_KEY, (list) =>
        list?.map((x) => (x.key === next.key ? next : x)),
      );
      setDrafts(({ [next.key]: _saved, ...rest }) => rest);
      setTouched(false);
      onSaved(t('admin.emailSettings.templates.saved'));
    },
    onError: (err: Error) => onError(err.message),
  });

  const sendTest = useMutation({
    mutationFn: (input: { key: string; content: EmailTemplateContent }) =>
      adminService.sendTestEmailTemplate(input.key, input.content),
    onSuccess: ({ sentTo }) =>
      onSaved(t('admin.emailSettings.templates.testSent', { email: sentTo })),
    onError: (err: Error) => onError(err.message),
  });

  const setDraft = (next: EmailTemplateContent) => {
    if (template) setDrafts({ ...drafts, [template.key]: next });
  };

  const insert = (name: string) => {
    if (!draft) return;
    const field = lastField.current;
    const el = inputs.current[field];
    const token = `{{${name}}}`;
    const value = draft[field];
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? start;
    setDraft({ ...draft, [field]: value.slice(0, start) + token + value.slice(end) });
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const guard = (action: () => void) => {
    setTouched(true);
    if (valid) action();
  };

  const fieldError = (field: Field) => {
    const code = errors?.[field as 'subject' | 'greeting' | 'intro'];
    return touched && code ? t(`admin.emailSettings.templates.errors.${code}`) : null;
  };

  const renderField = (field: (typeof FIELDS)[number]) => {
    if (!draft) return null;
    const id = `email-template-${field.key}`;
    const common = {
      id,
      value: draft[field.key],
      onFocus: () => {
        lastField.current = field.key;
      },
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        setDraft({ ...draft, [field.key]: e.target.value }),
      className: cn(adminFieldClass, field.multiline && 'min-h-16 py-2 leading-relaxed'),
    };
    return (
      <Field
        labelSize='sm'
        key={field.key}
        label={t(`admin.emailSettings.templates.${field.key}`)}
        htmlFor={id}
        required={field.required}
        hint={field.required ? undefined : t('admin.emailSettings.templates.optional')}
        error={fieldError(field.key)}
      >
        {field.multiline ? (
          <textarea
            {...common}
            ref={(el) => {
              inputs.current[field.key] = el;
            }}
            rows={2}
            maxLength={2000}
          />
        ) : (
          <input
            {...common}
            ref={(el) => {
              inputs.current[field.key] = el;
            }}
            maxLength={field.key === 'subject' ? 200 : 2000}
          />
        )}
      </Field>
    );
  };

  return (
    <Card radius='2xl' title={t('admin.emailSettings.templates.title')}>
      {isLoading ? (
        <p className='text-sm text-studio-ink-subtle'>
          {t('admin.emailSettings.templates.loading')}
        </p>
      ) : isError || !template || !draft || !errors ? (
        <div className='flex flex-wrap items-center gap-3' role='alert'>
          <p className='text-sm text-studio-danger'>{(error as Error | null)?.message}</p>
          <Button radius='xl' density='comfortable' size='sm' onClick={() => refetch()}>
            {t('admin.emailSettings.templates.retry')}
          </Button>
        </div>
      ) : (
        <div className='grid gap-5 lg:grid-cols-[220px_minmax(0,1fr)]'>
          <nav aria-label={t('admin.emailSettings.templates.typesLabel')}>
            <ul className='space-y-1.5'>
              {data!.map((x) => {
                const active = x.key === template.key;
                return (
                  <li key={x.key}>
                    <button
                      type='button'
                      aria-pressed={active}
                      onClick={() => {
                        setSelectedKey(x.key);
                        setTouched(false);
                      }}
                      className={cn(
                        'w-full text-left px-3 py-2 rounded-xl border transition-colors cursor-pointer',
                        adminFocusRing,
                        active
                          ? 'border-studio-accent bg-studio-accent-soft'
                          : 'border-studio-line bg-studio-paper-pure hover:bg-studio-hover',
                      )}
                    >
                      <span className='flex items-start justify-between gap-2'>
                        <span className='text-sm font-semibold text-studio-ink'>
                          {t(`admin.emailSettings.templates.keys.${x.key}`, x.key)}
                        </span>
                        {(x.isCustomized || drafts[x.key]) && (
                          <Badge radius='md' wrap tone='brand'>
                            {t('admin.emailSettings.templates.customized')}
                          </Badge>
                        )}
                      </span>
                      {active && (
                        <span className='block mt-0.5 text-xs text-studio-ink-subtle line-clamp-1'>
                          {t(`admin.emailSettings.templates.when.${x.key}`, '')}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className='grid gap-5 2xl:grid-cols-2 min-w-0'>
            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                guard(() => save.mutate({ key: template.key, content: draft }));
              }}
              className='space-y-3 min-w-0'
            >
              {template.changedAt && (
                <p className='text-xs text-studio-ink-subtle'>
                  {t('admin.emailSettings.templates.changed', {
                    date: dateTime.format(new Date(template.changedAt)),
                    name: template.changedByName ?? '—',
                  })}
                </p>
              )}

              <div className='grid grid-cols-1 sm:grid-cols-2 gap-3'>
                {FIELDS.slice(0, 2).map(renderField)}
              </div>
              {renderField(FIELDS[2])}
              {template.hasCode && (
                <div className='flex items-center gap-2.5 px-3 py-2 rounded-xl border border-dashed border-studio-line bg-studio-hover'>
                  <KeyRound className='w-4 h-4 text-studio-ink-subtle shrink-0' aria-hidden />
                  <div className='min-w-0'>
                    <span className='text-xs font-semibold text-studio-ink-muted'>
                      {t('admin.emailSettings.templates.codeBox')}
                    </span>{' '}
                    <span className='text-xs text-studio-ink-subtle'>
                      {t('admin.emailSettings.templates.codeBoxHint')}
                    </span>
                  </div>
                </div>
              )}
              <div className='grid grid-cols-1 sm:grid-cols-2 gap-3'>
                {FIELDS.slice(3).map(renderField)}
              </div>

              <div className='space-y-2'>
                <p className='text-xs text-studio-ink-subtle'>
                  {t('admin.emailSettings.templates.insertLabel')}
                </p>
                <div className='flex flex-wrap gap-2'>
                  {template.placeholders.map((p) => (
                    <Button
                      radius='xl'
                      density='comfortable'
                      key={p}
                      size='sm'
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => insert(p)}
                    >
                      + {t(`admin.emailSettings.templates.fields.${p}`, p)}
                    </Button>
                  ))}
                </div>
                {errors.unknown.length > 0 && (
                  <p className='text-xs text-studio-danger' role='alert'>
                    {t('admin.emailSettings.templates.errors.unknown', {
                      placeholders: errors.unknown.map((n) => `{{${n}}}`).join(', '),
                    })}
                  </p>
                )}
              </div>

              <div className='flex flex-wrap justify-end gap-2 pt-2'>
                <Button
                  radius='xl'
                  density='comfortable'
                  onClick={() => setDraft(template.defaultContent)}
                  disabled={save.isPending}
                >
                  {t('admin.emailSettings.templates.useDefault')}
                </Button>
                <Button
                  radius='xl'
                  density='comfortable'
                  onClick={() =>
                    guard(() => sendTest.mutate({ key: template.key, content: draft }))
                  }
                  loading={sendTest.isPending}
                >
                  {t('admin.emailSettings.templates.sendTest')}
                </Button>
                <Button
                  radius='xl'
                  density='comfortable'
                  type='submit'
                  variant='primary'
                  loading={save.isPending}
                >
                  {t('admin.emailSettings.templates.save')}
                </Button>
              </div>
            </form>

            <section className='space-y-2 min-w-0' aria-live='polite'>
              <div>
                <p className='text-sm font-semibold text-studio-ink-muted'>
                  {t('admin.emailSettings.templates.preview')}
                </p>
                <p className='text-xs text-studio-ink-subtle'>
                  {t('admin.emailSettings.templates.previewHint')}
                </p>
              </div>
              <div className='rounded-xl border border-studio-line bg-studio-paper-pure overflow-hidden'>
                {preview.data ? (
                  <>
                    <p className='px-4 py-2 border-b border-studio-line text-sm font-semibold text-studio-ink break-all'>
                      {preview.data.subject}
                    </p>
                    <iframe
                      title={t('admin.emailSettings.templates.previewTitle')}
                      sandbox=''
                      srcDoc={`<!doctype html><meta charset="utf-8"><body style="margin:16px">${preview.data.bodyHtml}</body>`}
                      className={cn('w-full h-80 bg-white', preview.isFetching && 'opacity-60')}
                    />
                  </>
                ) : (
                  <p className='p-4 text-sm text-studio-ink-subtle'>
                    {preview.isError
                      ? (preview.error as Error).message
                      : t('admin.emailSettings.templates.previewLoading')}
                  </p>
                )}
              </div>
            </section>
          </div>
        </div>
      )}
    </Card>
  );
};
