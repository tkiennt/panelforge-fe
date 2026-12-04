import { Check } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Modal } from '@/shared/ui';
import { STUDIO_SIDEBAR_ARTWORK, type StudioSidebarArtworkId } from './studioSidebarArtwork';

export function StudioSidebarArtworkPicker({
  selected,
  onSelect,
  onClose,
}: {
  selected: StudioSidebarArtworkId | null;
  onSelect: (id: StudioSidebarArtworkId) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();

  return (
    <Modal
      className='profile-account-dialog'
      isOpen
      onClose={onClose}
      closeLabel={t('profile.close')}
      title={<span className='font-sans'>{t('profile.studio.sidebarArtwork.title')}</span>}
      size='lg'
    >
      <ul className='studio-sidebar-artwork-picker'>
        {STUDIO_SIDEBAR_ARTWORK.map(({ id, src }) => (
          <li key={id}>
            <button type='button' aria-pressed={selected === id} onClick={() => onSelect(id)}>
              <img src={src} alt='' width={112} height={110} loading='lazy' />
              {selected === id && (
                <Check className='studio-sidebar-artwork-check' size={15} aria-hidden='true' />
              )}
              <span>{t('profile.studio.sidebarArtwork.' + id)}</span>
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
