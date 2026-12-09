import React from 'react';
import { Languages } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import './reader-language-picker.css';

const interfaceLanguages = [
  { code: 'vi', name: 'Tiếng Việt' },
  { code: 'en', name: 'English' },
];

export const ReaderInterfaceLanguage: React.FC = () => {
  const { t, lang, setLang } = useTranslation();
  const label = t('workspace.reader.layout.interfaceLanguage');
  return (
    <label className='pf-reader-language-picker' title={label}>
      <Languages size={14} aria-hidden='true' />
      <span aria-hidden='true'>{lang.toUpperCase()}</span>
      <select
        aria-label={label}
        value={lang}
        onChange={(event) => {
          const code = event.target.value;
          if (code === 'vi' || code === 'en') setLang(code);
        }}
      >
        {interfaceLanguages.map(({ code, name }) => (
          <option key={code} value={code}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
};
