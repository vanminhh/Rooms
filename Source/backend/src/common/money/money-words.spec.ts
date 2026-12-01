import { moneyInWords } from './money-words.js';

describe('moneyInWords (CON-22)', () => {
  it.each([
    [0, 'Không đồng'],
    [2_500_000, 'Hai triệu năm trăm nghìn đồng'],
    [3_119_000, 'Ba triệu một trăm mười chín nghìn đồng'],
    [15_000, 'Mười lăm nghìn đồng'],
    [21_000, 'Hai mươi mốt nghìn đồng'],
    [25_000, 'Hai mươi lăm nghìn đồng'],
    [101_000, 'Một trăm linh một nghìn đồng'],
    [2_105_000, 'Hai triệu một trăm linh năm nghìn đồng'],
    [5_050_000, 'Năm triệu không trăm năm mươi nghìn đồng'],
    [1_000_500, 'Một triệu năm trăm đồng'],
    [1_000_000_000, 'Một tỷ đồng'],
    [2_147_483_647, 'Hai tỷ một trăm bốn mươi bảy triệu bốn trăm tám mươi ba nghìn sáu trăm bốn mươi bảy đồng'],
  ])('CON-22: %i đ → %s', (amount, words) => {
    expect(moneyInWords(amount)).toBe(words);
  });

  it.each([-1, 1.5, Number.NaN])('CON-22: rejects %s', amount => {
    expect(() => moneyInWords(amount)).toThrow(RangeError);
  });
});
