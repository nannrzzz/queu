alter table meetings add column if not exists recurrence text; -- none | daily | weekly | biweekly | monthly
alter table meetings add column if not exists recurrence_end_date text; -- ISO date, optional
