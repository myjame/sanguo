export function formatCurrency(value: number) {
  return Math.floor(value).toLocaleString('zh-CN');
}
