/**
 * The home screen's Upcoming events row (src/Components/Sections/UpcomingEvents.js):
 * date cards for the next events, and nothing at all when there are none.
 */
import React from 'react';
import {Text, TouchableOpacity} from 'react-native';
import renderer, {act} from 'react-test-renderer';
import {comnPost} from '../src/Services/Api/CommonServices';
import UpcomingEvents from '../src/Components/Sections/UpcomingEvents';

jest.mock('../src/Services/Api/CommonServices', () => ({comnPost: jest.fn()}));
jest.mock('../src/Services/responsive', () => ({useResponsive: () => ({isTablet: false})}));
jest.mock('react-native-vector-icons/Ionicons', () => 'Ionicons');
jest.mock('react-i18next', () => ({useTranslation: () => ({t: k => k, i18n: {language: 'en'}})}));

const flush = () => act(() => new Promise(r => setTimeout(r, 0)));
const page = items => Promise.resolve({data: {data: {data: items}}});
const texts = tree => tree.root.findAllByType(Text).map(n => [].concat(n.props.children).join(''));

const EVENTS = [
  {id: 3, title: 'Malvani food festival', start_date: '2027-01-04', end_date: '2027-01-04', venue_name: 'Dandi beach'},
  {id: 5, title: 'Masure village jatra', start_date: '2027-01-30', end_date: '2027-02-02', site: {name: 'Masure'}},
];

const mount = async props => {
  let tree;
  await act(async () => {
    tree = renderer.create(<UpcomingEvents navigation={{navigate: jest.fn()}} reloadKey="a" {...props} />);
  });
  await flush();
  return tree;
};

beforeEach(() => comnPost.mockReset());

it('asks for the next five upcoming events', async () => {
  comnPost.mockReturnValue(page([]));
  await mount();
  expect(comnPost).toHaveBeenCalledWith('v2/listEvents', {per_page: 5, page: 1, upcoming: true});
});

it('shows a date card for each event, with its place', async () => {
  comnPost.mockReturnValue(page(EVENTS));
  const tree = await mount();
  const shown = texts(tree);
  expect(shown).toEqual(expect.arrayContaining(['HOME.EVENTS_TITLE', 'Malvani food festival', 'Dandi beach', 'Masure village jatra', 'Masure', '4', '30']));
  expect(shown.some(s => /30 jan.* – 2 feb/i.test(s))).toBe(true);
});

it('opens an event, and See all opens the events list', async () => {
  comnPost.mockReturnValue(page(EVENTS));
  const navigation = {navigate: jest.fn()};
  const tree = await mount({navigation});
  const buttons = tree.root.findAllByType(TouchableOpacity);
  act(() => buttons[0].props.onPress());
  expect(navigation.navigate).toHaveBeenLastCalledWith('EventsList');
  act(() => buttons[2].props.onPress());
  expect(navigation.navigate).toHaveBeenLastCalledWith('EventDetail', {event: EVENTS[1]});
});

it('shows nothing when there are no upcoming events', async () => {
  comnPost.mockReturnValue(page([]));
  const tree = await mount();
  expect(tree.toJSON()).toBeNull();
});

it('asks nothing and shows nothing when Home is offline', async () => {
  comnPost.mockReturnValue(page(EVENTS));
  const tree = await mount({offline: true});
  expect(comnPost).not.toHaveBeenCalled();
  expect(tree.toJSON()).toBeNull();
});

it('asks again when Home reloads', async () => {
  comnPost.mockReturnValue(page(EVENTS));
  const navigation = {navigate: jest.fn()};
  let tree;
  await act(async () => {
    tree = renderer.create(<UpcomingEvents navigation={navigation} reloadKey="a" />);
  });
  await act(async () => {
    tree.update(<UpcomingEvents navigation={navigation} reloadKey="b" />);
  });
  expect(comnPost).toHaveBeenCalledTimes(2);
});
