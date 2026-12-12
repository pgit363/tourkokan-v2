/**
 * Every category the AI gateway can return must resolve to real artwork.
 *
 * The gateway normalises the catalogue's 81 category codes down to 17
 * (ExportAreaBundle::CATEGORY_MAP), and those normalised names are not the codes
 * the app's art is keyed on — "food" rather than "restaurant", "stay" rather than
 * "hotel_rooms". Anything that falls through lands on the generic map pin, which
 * is how every result in a list ends up looking identical.
 */
// Neither dependency is transformed by the react-native preset, and neither is
// exercised here — only the pure resolver functions are.
jest.mock('react-native-linear-gradient', () => 'LinearGradient');
jest.mock('react-native-vector-icons/MaterialCommunityIcons', () => 'Icon');

import {categoryIconName} from '../src/Components/Common/CategoryArt';
import {themeForCategories} from '../src/Services/categoryTheme';

// ExportAreaBundle::CATEGORY_MAP values, plus the 'other' fallback it applies.
const AI_CATEGORIES = [
  'temple', 'fort', 'beach', 'waterfall', 'church', 'mosque', 'museum', 'market',
  'island', 'river', 'garden', 'cave', 'viewpoint', 'lighthouse', 'stay', 'food',
];

// The map's own fallback for a code it does not recognise. A generic pin is the
// honest drawing for "we were not told what this is" — it just must not be what
// anything else lands on.
const UNCATEGORISED = 'other';

const asCategories = code => [{code, name: code}];

describe('AI category artwork', () => {
  it.each(AI_CATEGORIES)('%s resolves to a specific icon', code => {
    const icon = categoryIconName(asCategories(code));
    expect(icon).toBeTruthy();
    expect(icon).not.toBe('map-marker');
  });

  it.each(AI_CATEGORIES)('%s resolves to a specific theme', code => {
    const theme = themeForCategories(asCategories(code));
    expect(theme).toBeTruthy();
    expect(theme.accent).toMatch(/^#[0-9a-fA-F]{6}$/);
  });

  it('leaves the uncategorised fallback on the generic pin', () => {
    expect(categoryIconName(asCategories(UNCATEGORISED))).toBe('map-marker');
    expect(themeForCategories(asCategories(UNCATEGORISED)).accent).toMatch(
      /^#[0-9a-fA-F]{6}$/,
    );
  });

  it('gives visually distinct art to the categories Devgad actually holds', () => {
    const live = ['beach', 'fort', 'temple', 'waterfall', 'stay', 'food'];
    const icons = live.map(c => categoryIconName(asCategories(c)));
    expect(new Set(icons).size).toBe(live.length);
  });
});
