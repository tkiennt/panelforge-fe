import React from 'react';
import { SeriesCrewView } from '@/roles/producer/views/SeriesCrewView';

/** E06 · Nhân sự series của Editor: dùng cùng bảng nhân sự & khối lượng như Producer ở chế độ chỉ xem. */
export const EditorSeriesCrewView: React.FC = () => <SeriesCrewView readOnly />;

export default EditorSeriesCrewView;
