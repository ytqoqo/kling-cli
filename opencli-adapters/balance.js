import { cli, Strategy } from '@jackwener/opencli/registry';
cli({
    site: 'kling',
    name: 'balance',
    access: 'read',
    description: '可灵AI 查询余额 — 读取当前账户的点数余额',
    domain: 'klingai.com',
    strategy: Strategy.COOKIE,
    browser: true,
    columns: ['balance', 'unit', 'source'],
    pipeline: [
        { navigate: 'https://klingai.com/app/video/new' },
        { wait: 4 },
        { evaluate: `(async () => {
  const valueEl = document.querySelector('.point-box .value');
  if (valueEl) {
    const text = valueEl.textContent.trim();
    const num = parseInt(text.replace(/,/g, ''));
    if (!isNaN(num)) {
      return [{ balance: num, unit: 'P点', source: 'web' }];
    }
  }

  // fallback: 直接搜 .value 且父级含 point-box
  const allValues = document.querySelectorAll('.value');
  for (const el of allValues) {
    const parent = el.closest('[class*="point"], [class*="balance"], [class*="credit"]');
    if (parent) {
      const text = el.textContent.trim();
      const num = parseInt(text.replace(/,/g, ''));
      if (!isNaN(num)) {
        return [{ balance: num, unit: 'P点', source: 'web' }];
      }
    }
  }

  return [{ balance: null, unit: 'P点', source: 'not found' }];
})()
` },
        { map: {
                balance: '${{ item.balance }}',
                unit: '${{ item.unit }}',
                source: '${{ item.source }}',
            } },
    ],
});
