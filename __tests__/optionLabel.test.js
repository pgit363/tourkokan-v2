import {optionLabel} from '../src/Components/Marketplace/SchemaField';

const def = {options: ['Easy', 'Moderate'], mr_options: {Easy: 'सोपी'}};

test('a choice shows its Marathi name in Marathi', () => {
  expect(optionLabel(def, 'Easy', 'mr')).toBe('सोपी');
});

test('it stays as stored in English, or when no Marathi name exists', () => {
  expect(optionLabel(def, 'Easy', 'en')).toBe('Easy');
  expect(optionLabel(def, 'Moderate', 'mr')).toBe('Moderate');
  expect(optionLabel(undefined, 'Easy', 'mr')).toBe('Easy');
});
