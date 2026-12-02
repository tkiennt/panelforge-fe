# Motion Primitives

Component animation copy từ [ibelick/motion-primitives](https://github.com/ibelick/motion-primitives) (MIT), dùng package `motion` có sẵn.

| File | Dùng cho |
|---|---|
| `text-effect.tsx` | Chữ hiện dần theo từ/ký tự (tiêu đề hero) |
| `in-view.tsx` | Hiện khối khi cuộn tới |
| `animated-group.tsx` | Các thẻ trong lưới hiện lần lượt |
| `transition-panel.tsx` | Chuyển nội dung khi đổi tab |
| `border-trail.tsx` | Viền chạy sáng quanh thẻ nổi bật |

Thêm component mới: copy file từ `components/core/` của repo gốc vào đây, giữ dòng ghi nguồn ở đầu file. Tôn trọng `prefers-reduced-motion` khi dùng (vd `useReducedMotion` của `motion/react`).
