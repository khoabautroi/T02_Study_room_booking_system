# StudySpace Frontend Skeleton

Màn hình khởi động kiểm tra kết nối với FastAPI. Xem [hướng dẫn chạy cả hai thành phần](../../README.md) để cấu hình Android Emulator hoặc điện thoại thật.

## Chạy ứng dụng

```powershell
npm ci
npx expo start
```

## Cấu trúc

```text
App.tsx
src/
├── features/
│   ├── auth/       # gồm profile
│   ├── rooms/      # gồm availability
│   ├── bookings/   # gồm cancellation và notifications
│   └── admin/
└── shared/         # chỉ tạo code dùng chung khi cần
```

Chi tiết screen, hook, API và luồng nghiệp vụ nằm trong `../../SYSTEM_BLUEPRINT.md`. Owner của feature tự tạo file cần thiết khi bắt đầu task.
