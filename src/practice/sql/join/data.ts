export const joinLessonId = 'sql-join-payment-attempts'
type Order = readonly [id: number, amount: number]
type Attempt = readonly [id: number, order: number]
const fixture = (orders: readonly Order[], attempts: readonly Attempt[]) => ({ orders, attempts })
export const sample = fixture([[101, 500], [102, 300], [103, 200]], [[1, 101], [2, 101], [3, 101], [4, 102]])
export const edge = fixture([[211, 500], [212, 500], [213, 100]], [[1, 211], [2, 211], [3, 212]])
export const example = 'SELECT o.order_id, p.attempt_id\nFROM orders o\nLEFT JOIN payment_attempts p ON p.order_id = o.order_id;'
export const answer = 'SELECT o.order_id, o.amount, COUNT(p.attempt_id) AS attempt_count FROM orders o LEFT JOIN payment_attempts p ON p.order_id = o.order_id GROUP BY o.order_id, o.amount'
export const seed = ({ orders, attempts }: typeof sample) => `
CREATE TABLE orders (order_id INTEGER PRIMARY KEY, amount INTEGER NOT NULL);
CREATE TABLE payment_attempts (attempt_id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders);
INSERT INTO orders VALUES ${orders.map(r => '(' + r.join(',') + ')').join(',')};
INSERT INTO payment_attempts VALUES ${attempts.map(r => '(' + r.join(',') + ')').join(',')};
`
