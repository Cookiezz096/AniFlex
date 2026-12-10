/**
 * MyListContext.jsx
 * Manages the user's saved anime list with localStorage persistence.
 * Accessible throughout the app via useMyList() hook.
 */
import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';

const MY_LIST_KEY = 'aniflix_my_list_v1';

const MyListContext = createContext(null);

export function MyListProvider({ children }) {
  const [myList, setMyList] = useState(() => {
    try {
      const stored = localStorage.getItem(MY_LIST_KEY);
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });

  // Persist to localStorage on every change
  useEffect(() => {
    try {
      localStorage.setItem(MY_LIST_KEY, JSON.stringify(myList));
    } catch {/* ignore quota errors */}
  }, [myList]);

  const addToList = useCallback((anime) => {
    setMyList((prev) => {
      if (prev.some((a) => a.id === anime.id)) return prev;
      return [anime, ...prev];
    });
  }, []);

  const removeFromList = useCallback((animeId) => {
    setMyList((prev) => prev.filter((a) => a.id !== animeId));
  }, []);

  const toggleList = useCallback((anime) => {
    setMyList((prev) => {
      if (prev.some((a) => a.id === anime.id)) {
        return prev.filter((a) => a.id !== anime.id);
      }
      return [anime, ...prev];
    });
  }, []);

  const isInList = useCallback(
    (animeId) => myList.some((a) => a.id === animeId),
    [myList]
  );

  return (
    <MyListContext.Provider value={{ myList, addToList, removeFromList, toggleList, isInList }}>
      {children}
    </MyListContext.Provider>
  );
}

export function useMyList() {
  const ctx = useContext(MyListContext);
  if (!ctx) throw new Error('useMyList must be used inside MyListProvider');
  return ctx;
}
