import { Button, ButtonLink, ConfirmDialog, Drawer, Modal, type ModalSize } from '@/shared/ui';

const modalSizes = ['sm', 'md', 'lg', 'xl', 'full'] as const;
const drawerSizes = ['sm', 'md', 'lg'] as const;
const confirmVariants = ['default', 'danger', 'type-to-confirm'] as const;

export function GalleryOverlays({ value, onClose }: { value: string | null; onClose: () => void }) {
  const [, variant] = value?.split(':') ?? [];
  const modalSize: ModalSize = modalSizes.find((size) => size === variant) ?? 'md';
  const drawerSize = drawerSizes.find((size) => size === variant) ?? 'md';
  const confirmVariant = confirmVariants.find((kind) => kind === variant) ?? 'danger';
  const footer = <Button onClick={onClose}>Done</Button>;
  const links = [
    ...modalSizes.map((size) => ({ key: `modal:${size}`, label: `Modal ${size}` })),
    ...drawerSizes.map((size) => ({ key: `drawer:${size}`, label: `Drawer ${size}` })),
    { key: 'drawer:left', label: 'Left drawer' },
    ...confirmVariants.map((kind) => ({ key: `confirm:${kind}`, label: `Confirm ${kind}` })),
    { key: 'confirm:disabled', label: 'Confirm disabled' },
  ];

  return (
    <>
      <div className='flex flex-wrap gap-2'>
        {links.map(({ key, label }) => (
          <ButtonLink key={key} to={`?open=${key}`} preventScrollReset variant='secondary'>
            {label}
          </ButtonLink>
        ))}
      </div>
      <Modal
        isOpen={value?.split(':')[0] === 'modal'}
        title='Preview chapter'
        description='Check the draft before publishing.'
        closeLabel='Close modal'
        size={modalSize}
        onClose={onClose}
        footer={footer}
      >
        Lantern of the Tide
      </Modal>
      <Drawer
        isOpen={value?.split(':')[0] === 'drawer'}
        title='Chapter details'
        closeLabel='Close drawer'
        size={drawerSize}
        placement={variant === 'left' ? 'left' : 'right'}
        onClose={onClose}
        footer={footer}
      >
        Lantern of the Tide
      </Drawer>
      <ConfirmDialog
        key={value}
        isOpen={value?.split(':')[0] === 'confirm'}
        title='Remove chapter?'
        variant={confirmVariant}
        description='The draft will be removed from this series.'
        confirmationText='REMOVE'
        confirmationInputLabel='Type REMOVE'
        confirmDisabled={variant === 'disabled'}
        confirmLabel='Remove'
        cancelLabel='Cancel'
        closeLabel='Close confirmation'
        onCancel={onClose}
        onConfirm={onClose}
      />
    </>
  );
}
