// Giữ đường import cũ; mô hình việc dùng chung nằm ở `@/shared/lib/myTodos` (CTR-02).
export {
  lotHref,
  todosFromMyWork as flattenMyWork,
  type MyTodo as WorkItem,
  type WorkBucket,
} from '@/shared/lib/myTodos';
