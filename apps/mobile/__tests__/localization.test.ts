import ar from '../src/localization/locales/ar.json';
import en from '../src/localization/locales/en.json';
import ur from '../src/localization/locales/ur.json';

const keys = (o: object, p = ''): string[] =>
  Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? keys(v as object, `${p}${k}.`) : [`${p}${k}`])).sort();

test('every language has exactly the English keys', () => {
  expect(keys(ar)).toEqual(keys(en));
  expect(keys(ur)).toEqual(keys(en));
});
