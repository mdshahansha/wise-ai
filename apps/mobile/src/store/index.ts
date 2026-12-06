import { configureStore } from '@reduxjs/toolkit';
import { useDispatch, useSelector } from 'react-redux';
import auth from './authSlice';
import settings from './settingsSlice';
import sync from '../offline/syncSlice';
import { bindSync } from '../offline/syncEngine';

export const makeStore = () => {
  const s = configureStore({ reducer: { auth, settings, sync } });
  bindSync({ getHost: () => s.getState().auth.hostUrl, dispatch: s.dispatch as never });
  return s;
};
export const store = makeStore();

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
export const useAppDispatch = useDispatch.withTypes<AppDispatch>();
export const useAppSelector = useSelector.withTypes<RootState>();
