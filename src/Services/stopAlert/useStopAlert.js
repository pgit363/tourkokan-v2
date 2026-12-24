/**
 * Stop alert (TK-34) for screens: the running alert, kept current.
 * null when no alert runs.
 */
import {useEffect, useState} from 'react';
import {getStopAlert, subscribe} from './service';

export const useStopAlert = () => {
  const [alert, setAlert] = useState(getStopAlert());
  useEffect(() => {
    setAlert(getStopAlert());
    // A new object each time, so the screen redraws on every reading.
    return subscribe(next => setAlert(next ? {...next} : null));
  }, []);
  return alert;
};

export default useStopAlert;
