/**
 * The welcome screen between signing in and Home (WelcomeTransition).
 *
 * Sign-in shows it; Home hides it once it has drawn its content, so the login
 * screen is never seen again after the traveller has chosen their account. A
 * sign-out (ResetStore) takes it down with everything else.
 */
import {createSlice} from '@reduxjs/toolkit';

const welcome = createSlice({
  name: 'welcome',
  initialState: {visible: false},
  reducers: {
    welcomeShown(state) {
      state.visible = true;
    },
    welcomeHidden(state) {
      state.visible = false;
    },
  },
  extraReducers: builder => {
    builder.addMatcher(
      action => action.type === 'ResetStore',
      () => ({visible: false}),
    );
  },
});

export const {welcomeShown, welcomeHidden} = welcome.actions;
export default welcome.reducer;
