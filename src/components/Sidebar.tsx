import { useNavigate, useLocation } from 'react-router-dom';
import {
  MessageSquarePlus,
  History,
  FolderGit2,
  FolderKanban,
  Share2,
  Compass,
  Settings,
  User,
  ShieldCheck,
  Code2,
  Radio,
  Wand2,
  Box,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useChat } from '../contexts/ChatContext';
import PWAInstallButton from './PWAInstallButton';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function Sidebar({ isOpen, onClose }: SidebarProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { profile } = useAuth();
  const { startNewChat } = useChat();

  const isOwnerOrAdmin = profile?.role === 'owner' || profile?.role === 'admin';

  const menuItems = [
    {
      label: 'New Chat',
      icon: MessageSquarePlus,
      action: () => {
        startNewChat();
        navigate('/');
      },
      active: location.pathname === '/',
    },
    { label: 'History', icon: History, path: '/history', active: location.pathname === '/history' },
    { label: 'Script Vault', icon: FolderGit2, path: '/vault', active: location.pathname === '/vault' },
    { label: 'My Projects', icon: FolderKanban, path: '/projects', active: location.pathname === '/projects' },
    { label: 'Shared Projects', icon: Share2, path: '/shared', active: location.pathname === '/shared' },
    { label: 'Explore', icon: Compass, path: '/explore', active: location.pathname === '/explore' },
    { label: 'Code Editor', icon: Code2, path: '/editor', active: location.pathname === '/editor' },
    { label: 'Voice Live', icon: Radio, path: '/voice', active: location.pathname === '/voice' },
    { label: 'Image Studio', icon: Wand2, path: '/images', active: location.pathname === '/images' },
    { label: '3D Studio', icon: Box, path: '/studio-3d', active: location.pathname === '/studio-3d' },
    { label: 'Settings', icon: Settings, path: '/settings', active: location.pathname === '/settings' },
    { label: 'Account', icon: User, path: '/account', active: location.pathname === '/account' },
  ];

  if (isOwnerOrAdmin) {
    menuItems.push({
      label: 'Admin Dashboard',
      icon: ShieldCheck,
      path: '/admin',
      active: location.pathname === '/admin',
    });
  }

  const handleSelect = (item: (typeof menuItems)[number]) => {
    if (item.action) {
      item.action();
    } else if (item.path) {
      navigate(item.path);
    }
    onClose();
  };

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm transition-opacity"
          onClick={onClose}
        />
      )}

      <aside
        className={`fixed top-0 left-0 z-50 h-full w-72 bg-white dark:bg-[#141414] border-r border-neutral-200 dark:border-white/10 transform transition-transform duration-200 ease-out flex flex-col ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between px-4 h-14 border-b border-neutral-200 dark:border-white/10 shrink-0">
          <span className="font-semibold tracking-tight text-neutral-900 dark:text-white whitespace-nowrap">
            NexCode Studio
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-white/10 min-h-[40px] min-w-[40px] flex items-center justify-center"
            aria-label="Tutup menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {menuItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => handleSelect(item)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition text-left min-h-[44px] whitespace-nowrap ${
                  item.active
                    ? 'bg-cyan-500/10 text-cyan-600 dark:text-cyan-400'
                    : 'text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-white/10'
                }`}
              >
                <Icon className="w-4 h-4 text-cyan-500 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-neutral-200 dark:border-white/10 space-y-3 shrink-0">
          <PWAInstallButton compact />
          <div className="px-1">
            <div className="truncate text-sm font-medium text-neutral-900 dark:text-neutral-100">
              {profile?.username || 'Developer'}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 font-mono tabular-nums">
              <span className="capitalize">{profile?.plan || 'free'}</span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{profile?.role || 'user'}</span>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
