import React from 'react';
import { ImageOff } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import type { PageDto } from '@/services/page.service';
import type { PanelDto } from '@/types';
import { parseBoundingBox } from '@/shared/utils/panelBoundingBox';
import { PanelFrameOverlay } from '@/shared/components/PanelFrameOverlay';
import { Skeleton } from '@/shared/ui/Skeleton';
import { LetteringBalloonOverlay } from '@/shared/features/lettering/LetteringBalloonOverlay';
import { KeepOutZoneOverlay } from '@/shared/features/lettering/KeepOutZoneOverlay';
import type { PageArtworks } from '@/shared/features/lettering/pageArtworks';
import type { LetteringDesk } from '@/shared/features/lettering/useLetteringDesk';
import type { LetterReworkMark } from '@/roles/letterer/lib/letterPageState';
import { BalloonFloatingToolbar } from './BalloonFloatingToolbar';

/** Bề rộng trang ở mức thu phóng 100% (mock `.ws-*`). */
export const LETTERER_CANVAS_BASE_WIDTH = 480;
export const LETTERER_CANVAS_SURFACE_ID = 'letterer-canvas-surface';

export interface LettererDeskCanvasProps {
  page: PageDto;
  panels: PanelDto[];
  artworks: PageArtworks | null;
  isArtworksLoading: boolean;
  zoom: number;
  /** Độ đục lớp tranh nền, 0–1. */
  backgroundOpacity: number;
  readOnly: boolean;
  showKeepOut: boolean;
  showPanelFrames?: boolean;
  activeLang?: string;
  desk: LetteringDesk;
  /** Bóng Editor trả sửa (phiếu lớp Chữ còn mở trên trang). */
  reworkMarks?: LetterReworkMark[];
  /** Khung của dòng thoại đang kéo từ danh sách, để tô chỗ nên thả. */
  dropTargetPanelId?: string | null;
  /** Bấm vào bóng (kể cả bóng đang chọn sẵn) để mở thuộc tính. */
  onOpenElement?: () => void;
}

/** Trang đặt chữ: nền 3 cấp (tranh cả trang → tranh từng khung → trang trắng), vùng cấm, bóng thoại. */
export const LettererDeskCanvas: React.FC<LettererDeskCanvasProps> = ({
  page,
  panels,
  artworks,
  isArtworksLoading,
  zoom,
  backgroundOpacity,
  readOnly,
  showKeepOut,
  showPanelFrames = true,
  activeLang,
  desk,
  reworkMarks = [],
  dropTargetPanelId = null,
  onOpenElement,
}) => {
  const { t } = useTranslation();
  const pageWidth = page.widthPx || 1200;
  const pageHeight = page.heightPx || 1800;
  const { balloons, keepOut } = desk;
  const panelArtworks = artworks?.panelArtworks ?? {};
  const panelsWithArt = panels.filter((panel) => panelArtworks[panel.id]);

  const { selectedBalloon } = desk;
  const displayWidth = LETTERER_CANVAS_BASE_WIDTH * zoom;
  const dropTarget = dropTargetPanelId
    ? panels.find((panel) => panel.id === dropTargetPanelId)
    : undefined;
  const dropBox = dropTarget
    ? parseBoundingBox(dropTarget.boundingBox, pageWidth, pageHeight)
    : null;
  const showToolbar =
    selectedBalloon &&
    !readOnly &&
    !balloons.draggingId &&
    !balloons.resizingId &&
    !selectedBalloon.elementType.toUpperCase().includes('SOUND');

  const surface = (
    <div
      data-testid={LETTERER_CANVAS_SURFACE_ID}
      className='pf-paper-light relative shrink-0 overflow-hidden rounded-sm border border-studio-line/80 bg-studio-paper-pure shadow-md'
      style={{
        width: displayWidth,
        aspectRatio: `${pageWidth} / ${pageHeight}`,
      }}
      onClick={() => balloons.setSelectedElementId(null)}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('application/json')) e.preventDefault();
      }}
      onDrop={desk.handleDrop}
    >
      <div className='absolute inset-0' style={{ opacity: backgroundOpacity }}>
        {isArtworksLoading ? (
          <Skeleton className='h-full w-full rounded-none' />
        ) : artworks?.fullPage ? (
          <img
            src={artworks.fullPage.imageUrl}
            alt={artworks.fullPage.fileName}
            width={pageWidth}
            height={pageHeight}
            fetchPriority='high'
            className='pointer-events-none h-full w-full select-none object-contain'
          />
        ) : panelsWithArt.length > 0 ? (
          panelsWithArt.map((panel) => {
            const box = parseBoundingBox(panel.boundingBox, pageWidth, pageHeight);
            const art = panelArtworks[panel.id];
            return (
              <img
                key={panel.id}
                src={art.imageUrl}
                alt={art.fileName}
                width={box.pixelW}
                height={box.pixelH}
                className='pointer-events-none absolute select-none object-cover'
                style={{
                  left: `${box.percentX}%`,
                  top: `${box.percentY}%`,
                  width: `${box.percentW}%`,
                  height: `${box.percentH}%`,
                  clipPath:
                    box.corners && box.corners.length >= 3
                      ? `polygon(${box.corners.map(({ x, y }) => `${x * 100}% ${y * 100}%`).join(', ')})`
                      : undefined,
                }}
              />
            );
          })
        ) : (
          <div className='flex h-full w-full flex-col items-center justify-center gap-2 text-xs text-studio-ink-subtle'>
            <ImageOff className='h-4 w-4' aria-hidden='true' />
            {t('production.lettererDesk.noArtwork', 'Chưa có ảnh')}
          </div>
        )}
      </div>
      {showPanelFrames && panels.length > 0 && (
        <div inert>
          <PanelFrameOverlay
            panels={panels}
            pageWidth={pageWidth}
            pageHeight={pageHeight}
            artworks={panelArtworks}
            isLayoutSaved
            mode='page'
            canUploadArtwork={false}
            canSelectPanel={false}
          />
        </div>
      )}
      {(showKeepOut || keepOut.isDrawingMode) && (
        <KeepOutZoneOverlay
          zones={keepOut.zones}
          pageWidth={pageWidth}
          pageHeight={pageHeight}
          isDrawingMode={keepOut.isDrawingMode}
          readOnly={readOnly}
          onAddZone={(rect) => void keepOut.addZone(rect)}
          onDeleteZone={(id) => void keepOut.deleteZone(id)}
          onExitDrawingMode={() => keepOut.setIsDrawingMode(false)}
        />
      )}
      {balloons.pageElements.length > 0 && (
        <LetteringBalloonOverlay
          elements={balloons.pageElements}
          pageWidth={pageWidth}
          pageHeight={pageHeight}
          activeLang={activeLang}
          selectedId={balloons.selectedElementId}
          activeGestureId={balloons.draggingId || balloons.resizingId}
          readOnly={readOnly}
          keepOutZones={keepOut.zones}
          showOrder={desk.showBalloonOrder}
          onSelect={(id) => {
            balloons.setSelectedElementId(id);
            onOpenElement?.();
          }}
          onScale={balloons.scaleElement}
          onCopy={balloons.copyElement}
          onDelete={balloons.deleteElement}
          onDragStart={balloons.onDragStart}
          onDragMove={balloons.onDragMove}
          onDragEnd={balloons.onDragEnd}
          onResizeStart={balloons.onResizeStart}
          onResizeMove={balloons.onResizeMove}
          onResizeEnd={balloons.onResizeEnd}
          onTailChange={(id, tail) => void balloons.updateElementTail(id, tail)}
          outline='desk'
        />
      )}
      {reworkMarks.length > 0 && (
        <div
          className='pointer-events-none absolute inset-0 z-20'
          data-testid='letter-rework-marks'
        >
          {reworkMarks.map((mark, index) => (
            <div
              key={mark.id}
              title={mark.comment}
              className='absolute rounded-md border-2 border-dashed border-studio-danger bg-studio-danger/10'
              style={{
                left: `${mark.box.x * 100}%`,
                top: `${mark.box.y * 100}%`,
                width: `${mark.box.w * 100}%`,
                height: `${mark.box.h * 100}%`,
              }}
            >
              <span className='absolute -top-2.5 -left-2.5 flex size-5 items-center justify-center rounded-full bg-studio-danger text-xs font-bold text-white shadow-xs'>
                {index + 1}
              </span>
              <span className='sr-only'>
                {t('production.lettererDesk.reworkMark', { comment: mark.comment })}
              </span>
            </div>
          ))}
        </div>
      )}
      {dropTarget && dropBox && (
        <div
          data-testid='letterer-drop-target'
          className='pointer-events-none absolute z-20 flex items-start border-2 border-dashed border-studio-accent bg-studio-accent/10'
          style={{
            left: `${dropBox.percentX}%`,
            top: `${dropBox.percentY}%`,
            width: `${dropBox.percentW}%`,
            height: `${dropBox.percentH}%`,
          }}
        >
          <span className='m-1.5 rounded-full bg-studio-action px-2 py-0.5 text-xs font-semibold text-white'>
            {t('production.lettererDesk.dropHere', {
              panel: dropTarget.panelNumber || dropTarget.readingOrder || 1,
            })}
          </span>
        </div>
      )}
    </div>
  );

  return (
    <div className='relative mx-auto shrink-0'>
      {surface}
      {showToolbar && (
        <BalloonFloatingToolbar
          element={selectedBalloon}
          originalLang={activeLang ?? 'vi'}
          pageWidth={pageWidth}
          pageHeight={pageHeight}
          displayWidth={displayWidth}
          onChangeStyle={(patch) => balloons.updateElementStyle(selectedBalloon.elementId, patch)}
          onFitBalloon={() => void balloons.fitElementToText(selectedBalloon.elementId)}
          onDelete={() => balloons.deleteElement(selectedBalloon.elementId)}
        />
      )}
    </div>
  );
};
