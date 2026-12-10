/**
 * Navbar.jsx — Enhanced with React Router NavLink, My List badge, and debounced AniDoc suggestions
 */
import { useState, useEffect, useRef } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { Search, Bell, User, Menu, X, Tv } from 'lucide-react';
import { useMyList } from '../context/MyListContext';
import { getSearchSuggestions } from '../api/search';

const NAV_LINKS = [
  { label: 'Home', to: '/' },
  { label: 'Browse', to: '/browse' },
  { label: 'TV Shows', to: '/tv-shows' },
  { label: 'Movies', to: '/movies' },
  { label: 'New & Popular', to: '/new-popular' },
  { label: 'My List', to: '/my-list' },
];

export default function Navbar() {
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const { myList } = useMyList();
  const navigate = useNavigate();
  const searchBoxRef = useRef(null);

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Debounced autocomplete suggestions via AniDoc /suggest/
  useEffect(() => {
    const trimmed = query.trim();
    if (!showSearch || trimmed.length < 2) {
      setSuggestions([]);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => {
      getSearchSuggestions({ keyword: trimmed, perPage: 6, signal: controller.signal })
        .then((words) => {
          if (!controller.signal.aborted) {
            setSuggestions(words);
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setSuggestions([]);
          }
        });
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, showSearch]);

  // Close suggestion dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target)) {
        setSuggestions([]);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const executeSearch = (searchTerm) => {
    const trimmed = searchTerm.trim();
    if (!trimmed) return;
    navigate(`/browse?q=${encodeURIComponent(trimmed)}`);
    setShowSearch(false);
    setSuggestions([]);
    setQuery('');
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    executeSearch(query);
  };

  const linkClass = ({ isActive }) =>
    `text-sm font-medium transition-colors duration-200 hover:text-white whitespace-nowrap ${
      isActive ? 'text-white font-bold' : 'text-gray-300'
    }`;

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${
        scrolled
          ? 'bg-[#141414] shadow-md shadow-black/50'
          : 'bg-gradient-to-b from-black/80 via-black/40 to-transparent'
      }`}
    >
      <div className="mx-auto flex h-16 sm:h-20 max-w-7xl items-center gap-4 px-4 sm:px-8 lg:px-12">
        {/* Mobile menu toggle */}
        <button
          onClick={() => setOpen(!open)}
          className="rounded-md p-1.5 text-gray-300 hover:bg-white/10 md:hidden"
          aria-label="Toggle menu"
        >
          {open ? <X size={22} /> : <Menu size={22} />}
        </button>

        {/* ANIFLIX Logo */}
        <NavLink to="/" className="flex items-center gap-2 group shrink-0">
          <span className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded bg-[#E50914] shadow-md shadow-red-900/40 transition group-hover:scale-105">
            <Tv size={20} className="text-white" />
          </span>
          <span className="text-xl sm:text-2xl font-black tracking-tight text-white">
            ANI<span className="text-[#E50914]">FLIX</span>
          </span>
        </NavLink>

        {/* Desktop Nav Links */}
        <nav className="ml-4 hidden items-center gap-5 md:flex lg:gap-7" aria-label="Main navigation">
          {NAV_LINKS.map(({ label, to }) => (
            <NavLink key={to} to={to} end={to === '/'} className={linkClass}>
              {label === 'My List' && myList.length > 0 ? (
                <span className="relative">
                  {label}
                  <span className="absolute -top-1.5 -right-3.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#E50914] text-[9px] font-black text-white shadow">
                    {myList.length > 99 ? '99+' : myList.length}
                  </span>
                </span>
              ) : (
                label
              )}
            </NavLink>
          ))}
        </nav>

        {/* Right side */}
        <div className="ml-auto flex items-center gap-3 sm:gap-4" ref={searchBoxRef}>
          {/* Expandable Search + Suggestions */}
          <div className="relative">
            <form
              onSubmit={handleSubmit}
              className={`flex items-center transition-all duration-300 ${
                showSearch
                  ? 'w-44 sm:w-64 border border-white/20 bg-black/85 px-2.5 py-1.5 rounded'
                  : 'w-8'
              }`}
            >
              <button
                type="button"
                onClick={() => setShowSearch(!showSearch)}
                className="text-gray-200 hover:text-white shrink-0"
                aria-label="Search"
              >
                <Search size={19} />
              </button>
              {showSearch && (
                <input
                  type="text"
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search anime, movies..."
                  className="ml-2 w-full bg-transparent text-xs sm:text-sm text-white placeholder-gray-400 outline-none"
                />
              )}
            </form>

            {showSearch && suggestions.length > 0 && (
              <ul className="absolute right-0 mt-1.5 w-64 overflow-hidden rounded-lg border border-zinc-700 bg-zinc-900 shadow-2xl z-50">
                {suggestions.map((word) => (
                  <li key={word}>
                    <button
                      type="button"
                      onClick={() => executeSearch(word)}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-zinc-200 hover:bg-zinc-800 hover:text-white transition"
                    >
                      <Search size={12} className="text-zinc-500 shrink-0" />
                      <span className="truncate">{word}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <button className="text-gray-300 transition hover:text-white" aria-label="Notifications">
            <Bell size={19} />
          </button>

          <div className="flex items-center gap-1 cursor-pointer group">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded overflow-hidden bg-red-600 font-bold text-xs text-white">
              <User size={18} />
            </div>
            <span className="hidden text-xs text-gray-300 group-hover:text-white sm:inline">▼</span>
          </div>
        </div>
      </div>

      {/* Mobile navigation */}
      {open && (
        <nav className="border-t border-zinc-800 bg-[#141414] px-4 py-3 md:hidden space-y-1" aria-label="Mobile navigation">
          {NAV_LINKS.map(({ label, to }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                `flex items-center justify-between rounded px-3 py-2 text-sm transition hover:bg-white/10 ${
                  isActive ? 'text-white font-bold bg-white/5' : 'text-gray-300 hover:text-white'
                }`
              }
            >
              <span>{label}</span>
              {label === 'My List' && myList.length > 0 && (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-black text-white">
                  {myList.length}
                </span>
              )}
            </NavLink>
          ))}
        </nav>
      )}
    </header>
  );
}
