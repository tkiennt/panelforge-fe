// src/services/notification.service.ts
import axiosClient from '../api/axiosClient';
import { NotificationListDto, NotificationDto } from '@/types';
import { AI_IMAGE_UI_ENABLED } from '@/shared/features/ai-agents/aiImageFeature';

export const notificationService = {
  /**
   * Lấy danh sách thông báo của người dùng hiện tại (GET /api/notifications)
   */
  getNotifications: async (
    unreadOnly = false,
    pageIndex = 1,
    pageSize = 20,
    trashed = false,
  ): Promise<NotificationListDto> => {
    try {
      const response = await axiosClient.get<NotificationListDto>('/notifications', {
        params: {
          unreadOnly,
          pageIndex,
          pageSize,
          trashed,
        },
      });
      const data = response.data || {
        items: [],
        totalCount: 0,
        unreadCount: 0,
        pageIndex: 1,
        pageSize: 20,
      };
      if (AI_IMAGE_UI_ENABLED) return data;
      const hidden = data.items.filter((n) => n.type === 'AiImageQuotaWarning');
      if (hidden.length === 0) return data;
      return {
        ...data,
        items: data.items.filter((n) => n.type !== 'AiImageQuotaWarning'),
        totalCount: Math.max(0, data.totalCount - hidden.length),
        unreadCount: Math.max(0, data.unreadCount - hidden.filter((n) => !n.readAt).length),
      };
    } catch (error) {
      console.warn('Không thể nạp danh sách thông báo:', error);
      return {
        items: [],
        totalCount: 0,
        unreadCount: 0,
        pageIndex: 1,
        pageSize: 20,
      };
    }
  },

  /**
   * Đánh dấu một thông báo là đã đọc (POST /api/notifications/{id}/read)
   */
  markAsRead: async (notificationId: string): Promise<number> => {
    try {
      const response = await axiosClient.post<{ marked: number }>(
        `/notifications/${notificationId}/read`,
      );
      return response.data?.marked ?? 1;
    } catch (error) {
      console.error('Không thể đánh dấu đã đọc:', error);
      return 0;
    }
  },

  /** Đưa một thông báo về chưa đọc (POST /api/notifications/{id}/unread). Ném lỗi để màn hình báo cho người dùng. */
  markAsUnread: async (notificationId: string): Promise<void> => {
    await axiosClient.post(`/notifications/${notificationId}/unread`);
  },

  /** Bỏ thông báo vào thùng rác (DELETE /api/notifications/{id}). Ném lỗi để màn hình báo cho người dùng. */
  moveToTrash: async (notificationId: string): Promise<void> => {
    await axiosClient.delete(`/notifications/${notificationId}`);
  },

  /** Khôi phục thông báo từ thùng rác (POST /api/notifications/{id}/restore). */
  restore: async (notificationId: string): Promise<void> => {
    await axiosClient.post(`/notifications/${notificationId}/restore`);
  },

  /**
   * Đánh dấu tất cả thông báo là đã đọc (POST /api/notifications/read-all)
   */
  markAllAsRead: async (): Promise<number> => {
    try {
      const response = await axiosClient.post<{ marked: number }>('/notifications/read-all');
      return response.data?.marked ?? 0;
    } catch (error) {
      console.error('Không thể đánh dấu đọc tất cả:', error);
      return 0;
    }
  },

  /**
   * Kích hoạt quét thông báo nhắc việc và yêu cầu sửa sắp/đã quá hạn (POST /api/notifications/send-reminders)
   */
  sendReminders: async (leadHours = 24): Promise<{ created: number }> => {
    try {
      const response = await axiosClient.post<{ created: number }>(
        '/notifications/send-reminders',
        null,
        {
          params: { leadHours },
        },
      );
      return response.data || { created: 0 };
    } catch (error) {
      console.error('Không thể kích hoạt gửi thông báo nhắc hạn:', error);
      return { created: 0 };
    }
  },
};
