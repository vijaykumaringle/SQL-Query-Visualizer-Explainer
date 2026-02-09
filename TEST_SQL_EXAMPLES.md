# Test SQL Examples

Use these SQL queries to test the extension:

## Simple SELECT
```sql
SELECT * FROM users;
```

## SELECT with JOIN
```sql
SELECT u.name, p.title 
FROM users u 
JOIN posts p ON u.id = p.user_id;
```

## Multiple JOINs
```sql
SELECT u.name, p.title, c.content
FROM users u
INNER JOIN posts p ON u.id = p.user_id
LEFT JOIN comments c ON p.id = c.post_id
WHERE u.active = true;
```

## Complex query
```sql
SELECT 
  u.name,
  COUNT(p.id) as post_count
FROM users u
LEFT JOIN posts p ON u.id = p.user_id
WHERE u.created_at > '2024-01-01'
GROUP BY u.id, u.name
HAVING COUNT(p.id) > 5
ORDER BY post_count DESC;
```

## With schema prefix
```sql
SELECT * FROM public.users u
JOIN public.posts p ON u.id = p.user_id;
```

## With aliases
```sql
SELECT u.name AS user_name, p.title AS post_title
FROM users AS u
JOIN posts AS p ON u.user_id = p.author_id;
```
