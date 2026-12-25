import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { artworkService } from '@/services/artwork.service';
import type { VisualDeviationDto } from '@/types/pipeline';
import { withDesignSheets } from './designSheets';
import { VisionFindingImages } from './VisionFindingImages';

const finding: VisualDeviationDto = {
  findingId: 'finding',
  chapterId: 'chapter',
  characterId: 'mai',
  characterName: 'Mai',
  characterSheetVersion: 2,
  characterSheetImageUrl: null,
  assetReferenceId: 'asset',
  artworkUrl: null,
  similarityScore: 0.4,
  threshold: 0.75,
  isDeviation: true,
  severity: 'Warning',
  message: 'Hair',
  status: 'Open',
  detectedAt: '2026-11-30T08:00:00Z',
};
const sheet = { id: 'mai', versionNumber: 2, imageUrl: 'https://cdn.example/sheet.png' };

function renderImages(enabled?: boolean) {
  const [item] = withDesignSheets([finding], [sheet]);
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <VisionFindingImages
        finding={item}
        enabled={enabled}
        sheetLabel='Sheet'
        artworkLabel='Artwork'
      />
    </QueryClientProvider>,
  );
}

describe('VisionFindingImages', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  it('loads the checked asset alongside the matching sheet', async () => {
    const url = 'https://cdn.example/art.png';
    const access = vi
      .spyOn(artworkService, 'getArtworkAccessLink')
      .mockResolvedValue({ url, expiresAtUtc: '2099-01-01T00:00:00Z' });
    renderImages();
    expect(await screen.findByAltText('Artwork')).toHaveAttribute('src', url);
    expect(screen.getByAltText('Sheet')).toHaveAttribute('src', sheet.imageUrl);
    expect(access).toHaveBeenCalledWith('chapter', 'asset');
  });
  it('requests neither image while disabled', () => {
    const access = vi.spyOn(artworkService, 'getArtworkAccessLink').mockRejectedValue(new Error());
    renderImages(false);
    expect(access).not.toHaveBeenCalled();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });
  it('announces a failed link and keeps the sheet visible', async () => {
    vi.spyOn(artworkService, 'getArtworkAccessLink').mockRejectedValue(new Error());
    renderImages();
    expect(await screen.findByRole('alert')).toHaveTextContent('Không mở được ảnh đã chấm.');
    expect(screen.getByAltText('Sheet')).toBeVisible();
    expect(screen.queryByAltText('Artwork')).not.toBeInTheDocument();
  });
});

describe('withDesignSheets', () => {
  it('rejects another version, another character and unknown versions', () => {
    expect(
      withDesignSheets(
        [finding],
        [
          { ...sheet, versionNumber: 1 },
          { ...sheet, id: 'other' },
        ],
      )[0].characterSheetImageUrl,
    ).toBeNull();
    expect(
      withDesignSheets(
        [{ ...finding, characterSheetVersion: null }],
        [{ ...sheet, versionNumber: null }],
      )[0].characterSheetImageUrl,
    ).toBeNull();
  });
  it('keeps the URL from the report', () => {
    const report = { ...finding, characterSheetImageUrl: 'report.png' };
    expect(withDesignSheets([report], [sheet])).toEqual([report]);
  });
});
