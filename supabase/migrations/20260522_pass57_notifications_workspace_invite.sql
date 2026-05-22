-- Pass 57: extend notifications for workspace invite notifications

alter table notifications
  alter column meeting_id drop not null,
  alter column meeting_title drop not null;

alter table notifications
  add column if not exists metadata jsonb;

create index if not exists notifications_user_type_unread_idx
  on notifications(user_id, type, is_read);
