import { Portal } from "../components/Portal";
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useSearchParams } from "react-router-dom";
import { useAppNavigate } from '../components/PageTransition';
import { motion, AnimatePresence } from 'motion/react';
import { PageHeader } from '../components/PageHeader';
import { Search, Plus, Tag as TagIcon, SlidersHorizontal, SearchX, FileText, Star, RotateCcw } from 'lucide-react';
import { SearchField } from '../components/SearchField';
import { db } from '../db/database';
import { useLiveQuery } from 'dexie-react-hooks';
import { DuaRecord } from '../types/db';
import { DuaCard } from '../components/duas/DuaCard';
import { AddEditDuaModal } from '../components/duas/AddEditDuaModal';
import { TagManagerModal } from '../components/duas/TagManagerModal';
import { DuaReadingView } from '../components/duas/DuaReadingView';
import { SwipeToDeleteItem } from '../components/SwipeToDeleteItem';
import { Dialog } from '../components/Dialog';
import { useToastState } from '../hooks/useToast';
import { useMobileStickyScroll } from '../hooks/useMobileStickyScroll';
import { usePendingChanges } from '../context/PendingChangesContext';
import { ResetService } from '../services/resetService';
import { RestoreDefaultModal } from '../components/RestoreDefaultModal';

interface DuasPageProps {
  onShowToast: (message: string, type?: 'info' | 'success' | 'error' | 'warning', duration?: number, action?: { label: string; onClick: () => void }) => void;
}

export const DuasPage: React.FC<DuasPageProps> = ({ onShowToast }) => {
  const isStickyVisible = useMobileStickyScroll();
  const [searchQuery, setSearchQuery] = useState('');
  const navigate = useAppNavigate();
  const { addChange } = usePendingChanges();
  const [activeTag, setActiveTag] = useState<string>('all');
  
  const [isAddEditModalOpen, setIsAddEditModalOpen] = useState(false);
  const [editingDua, setEditingDua] = useState<DuaRecord | null>(null);
  
  const [isTagManagerOpen, setIsTagManagerOpen] = useState(false);
  const [duaToDelete, setDuaToDelete] = useState<DuaRecord | null>(null);
  
  const [searchParams, setSearchParams] = useSearchParams();
  const readingDuaId = searchParams.get('dua');

  const duas = useLiveQuery(() => db.duaContents.toArray()) || [];
  const tags = useLiveQuery(() => db.duaTags.toArray()) || [];

  const sortedTags = useMemo(() => {
    return [...tags].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [tags]);

  const readingDua = useMemo(() => {
    if (!readingDuaId) return null;
    return duas.find(d => d.id === Number(readingDuaId)) || null;
  }, [readingDuaId, duas]);

  const filteredDuas = useMemo(() => {
    let result = duas.filter((dua) => {
      // 1. Search filter
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const matchesSearch = 
          dua.title.toLowerCase().includes(query) ||
          dua.arabicText.toLowerCase().includes(query) ||
          dua.persianTranslation.toLowerCase().includes(query) ||
          (dua.tags && dua.tags.some(t => t.toLowerCase().includes(query)));
        
        if (!matchesSearch) return false;
      }

      // 2. Tag filter
      if (activeTag === 'starred' || activeTag === 'favorites') {
        if (!dua.isFavorite) return false;
      } else if (activeTag !== 'all') {
        if (!dua.tags || !dua.tags.includes(activeTag)) return false;
      }

      return true;
    });

    // Sort by updatedAt descending
    result.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

    return result;
  }, [duas, searchQuery, activeTag]);

  const handleSaveDua = async (duaData: Omit<DuaRecord, 'id' | 'createdAt' | 'updatedAt'>) => {
    if (editingDua && editingDua.id) {
      await db.duaContents.update(editingDua.id, {
        ...duaData,
        updatedAt: new Date().toISOString(),
      });
      addChange(`ویرایش دعای "${duaData.title}"`, 'duas', 'update');
      
      // Update reading view if open
      if (readingDua && readingDua.id === editingDua.id) {
        const updated = await db.duaContents.get(editingDua.id);
        // URL param will automatically re-evaluate readingDua from 'duas' query
      }
    } else {
      await db.duaContents.add({
        ...duaData,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      addChange(`ایجاد دعای جدید "${duaData.title}"`, 'duas', 'create');
    }
    
    setIsAddEditModalOpen(false);
    setEditingDua(null);
  };

  const confirmDeleteDua = async (dua: DuaRecord) => {
    if (!dua.id) return;
    const deletedId = dua.id;
    
    await db.duaContents.delete(deletedId);
    addChange(`حذف دعای "${dua.title}"`, 'duas', 'delete');
    
    onShowToast('دعا حذف شد', 'success', 4000, {
      label: 'بازگردانی',
      onClick: async () => {
        await db.duaContents.put(dua);
        addChange(`بازگردانی دعای "${dua.title}"`, 'duas', 'create');
        onShowToast('دعا بازگردانده شد', 'success', 3500);
      }
    });
    
    if (readingDua?.id === deletedId) {
      setSearchParams({}, { replace: true });
    }
  };

  const handleDeleteDua = (id: number) => {
    const dua = duas.find(d => d.id === id);
    if (dua) {
      setDuaToDelete(dua);
    }
  };

  const handleToggleFavorite = async (id: number) => {
    const dua = await db.duaContents.get(id);
    if (dua) {
      const newState = !dua.isFavorite;
      await db.duaContents.update(id, { isFavorite: newState });
      addChange(newState ? `افزودن دعای "${dua.title}" به علاقه‌مندی‌ها` : `حذف دعای "${dua.title}" از علاقه‌مندی‌ها`, 'duas', 'update');
      if (readingDua?.id === id) {
        // State automatically re-evaluated from db query
      }
    }
  };

  const [isRestoreModalOpen, setIsRestoreModalOpen] = useState(false);
  const handleRestoreDefaults = () => {
    setIsRestoreModalOpen(true);
  };

  return (
    <div className="space-y-5 pb-20 relative" dir="rtl">
      {/* Header */}
      <PageHeader
        titleFa="دعاها"
        showBack
        onBackClick={() => navigate('/')}
        centered
      />

      {/* Live Search Field */}
      <div>
        <SearchField
          value={searchQuery}
          onChange={setSearchQuery}
          placeholderFa="جستجوی دعا، متن یا تگ‌ها..."
        />
      </div>

      {/* Tags Row */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-hide -mx-4 px-4">
        <button
          type="button"
          onClick={() => setIsTagManagerOpen(true)}
          className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-surface-elevated/80 text-secondary-theme hover:text-primary-theme hover:bg-surface-elevated border border-neutral-200/80 dark:border-neutral-800 transition-all flex items-center gap-1.5 shrink-0"
          title="مدیریت تگ‌ها"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
          <span className="hidden sm:inline">مدیریت تگ‌ها</span>
        </button>

        <div className="w-px h-5 bg-neutral-200 dark:bg-neutral-700 shrink-0 mx-1" />

        {/* Starred Filter Button (Icon only) */}
        <button
          type="button"
          onClick={() => setActiveTag(activeTag === 'starred' ? 'all' : 'starred')}
          className={`px-2.5 py-1.5 rounded-full text-xs font-semibold transition-all shrink-0 border flex items-center justify-center cursor-pointer ${
            activeTag === 'starred'
              ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
              : 'bg-surface-card text-amber-600 dark:text-amber-400 border-neutral-200/80 dark:border-neutral-800 hover:border-amber-300 dark:hover:border-amber-700'
          }`}
          title="نشان‌شده‌ها (ستاره‌دار)"
          aria-label="نشان‌شده‌ها (ستاره‌دار)"
        >
          <Star className={`w-3.5 h-3.5 ${activeTag === 'starred' ? 'fill-white' : 'fill-amber-500/20'}`} />
        </button>

        {/* All Tag */}
        <button
          type="button"
          onClick={() => setActiveTag('all')}
          className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all shrink-0 border cursor-pointer ${
            activeTag === 'all'
              ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
              : 'bg-surface-card text-secondary-theme border-neutral-200/80 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700'
          }`}
        >
          همه
        </button>

        {sortedTags.map(tag => (
          <button
            key={tag.id}
            type="button"
            onClick={() => setActiveTag(tag.name)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all shrink-0 border cursor-pointer ${
              activeTag === tag.name
                ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                : 'bg-surface-card text-secondary-theme border-neutral-200/80 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700'
            }`}
          >
            {tag.name}
          </button>
        ))}
      </div>

      <div>
        {filteredDuas.length === 0 ? (
          <div className="bg-surface-card border border-neutral-200/80 dark:border-neutral-800 rounded-3xl p-8 sm:p-12 text-center max-w-md mx-auto space-y-4 my-6">
            <div className="w-12 h-12 rounded-2xl bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center mx-auto">
              {searchQuery ? (
                <SearchX className="w-6 h-6" />
              ) : activeTag === 'starred' || activeTag === 'favorites' ? (
                <Star className="w-6 h-6 text-amber-500 fill-amber-500/20" />
              ) : activeTag !== 'all' ? (
                <TagIcon className="w-6 h-6" />
              ) : (
                <FileText className="w-6 h-6" />
              )}
            </div>

            <div className="space-y-1">
              <h3 className="text-base font-bold text-primary-theme">
                {searchQuery
                  ? 'دعایی پیدا نشد'
                  : activeTag === 'starred' || activeTag === 'favorites'
                  ? 'هیچ دعایی در لیست ستاره‌دار وجود ندارد'
                  : activeTag !== 'all'
                  ? `هیچ دعایی با تگ «${activeTag}» یافت نشد`
                  : 'هنوز دعایی اضافه نشده'}
              </h3>
              <p className="text-xs text-secondary-theme leading-relaxed">
                {searchQuery
                  ? 'عبارت دیگری را جستجو کنید یا فیلترها را تغییر دهید.'
                  : activeTag === 'starred' || activeTag === 'favorites'
                  ? 'می‌توانید با انتخاب آیکون ستاره در صفحه خواندن هر دعا، آن را به این لیست اضافه کنید.'
                  : activeTag !== 'all'
                  ? 'می‌توانید تگ دیگری را انتخاب کرده یا دعای جدیدی اضافه کنید.'
                  : 'با استفاده از دکمه افزودن، اولین دعای خود را ثبت کنید.'}
              </p>
            </div>

            {activeTag === 'all' && !searchQuery && (
              <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => { setEditingDua(null); setIsAddEditModalOpen(true); }}
                  className="w-full sm:w-auto px-5 py-2.5 bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold rounded-2xl shadow-md transition-all active:scale-95 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  افزودن دعای جدید
                </button>
                <button
                  type="button"
                  onClick={handleRestoreDefaults}
                  className="w-full sm:w-auto px-4 py-2.5 bg-surface-elevated hover:bg-neutral-200 dark:hover:bg-neutral-800 text-secondary-theme hover:text-primary-theme text-xs font-semibold rounded-2xl border border-theme transition-all active:scale-95 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  بارگذاری ادعیه پیش‌فرض
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
            {filteredDuas.map(dua => (
              <DuaCard 
                key={dua.id}
                dua={dua} 
                onSelect={(d) => setSearchParams({ dua: d.id.toString() })} 
                onDelete={(d) => handleDeleteDua(d.id!)}
              />
            ))}
          </div>
        )}
      </div>

      {/* FAB */}
      <Portal>
        <button
          onClick={() => { setEditingDua(null); setIsAddEditModalOpen(true); }}
          className={`fixed bottom-5 left-4 sm:bottom-6 sm:left-6 z-30 w-12 h-12 sm:w-14 sm:h-14 bg-purple-600 hover:bg-purple-700 text-white rounded-full shadow-lg shadow-purple-600/30 hover:shadow-xl transition-all duration-300 ease-in-out active:scale-90 flex items-center justify-center shrink-0 ${
            isStickyVisible ? 'translate-y-0 opacity-100 pointer-events-auto' : 'translate-y-[150%] opacity-0 pointer-events-none'
          }`}
        >
          <Plus className="w-6 h-6 sm:w-7 sm:h-7 stroke-[2.5]" />
        </button>
      </Portal>

      {/* Modals */}
      <AddEditDuaModal
        isOpen={isAddEditModalOpen}
        dua={editingDua}
        onClose={() => { setIsAddEditModalOpen(false); setEditingDua(null); }}
        onSave={handleSaveDua}
      />

      <Portal><AnimatePresence>
        {isTagManagerOpen && (
          <div 
            key="duas-tag-manager"
            className="fixed inset-0 z-50 flex items-center justify-center p-3.5 sm:p-4" 
            dir="rtl"
          >
            <motion.div
              key="duas-tag-backdrop"
                                      initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.3, ease: "easeOut" } }}
            exit={{ opacity: 0, transition: { duration: 0.3, ease: "easeIn" } }}
              className="absolute inset-0 bg-black/50"
              onClick={() => setIsTagManagerOpen(false)}
            />
            <motion.div
              key="duas-tag-modal-card"
              initial={{ opacity: 0, scale: 0.75 }}
              animate={{ 
                opacity: [0, 1, 1, 1], 
                scale: [0.75, 1.05, 0.97, 1],
                transition: { duration: 0.45, ease: [0.175, 0.885, 0.32, 1.275], times: [0, 0.65, 0.85, 1] }
              }}
              exit={{ 
                opacity: [1, 1, 0], 
                scale: [1, 1.06, 0.7],
                transition: { duration: 0.35, ease: [0.6, -0.28, 0.735, 0.045], times: [0, 0.3, 1] }
              }}
              className="relative w-[calc(100%-1.75rem)] max-w-md h-[80vh] sm:h-[600px] bg-surface-bg rounded-3xl shadow-2xl flex flex-col overflow-hidden my-auto"
            >
              <TagManagerModal 
                isOpen={isTagManagerOpen}
                onClose={() => setIsTagManagerOpen(false)} 
                onSelectTagFilter={(tag) => setActiveTag(tag)}
              />
            </motion.div>
          </div>
        )}
      </AnimatePresence></Portal>

      {/* Delete Confirmation Dialog */}
      <Dialog
        isOpen={!!duaToDelete}
        onClose={() => setDuaToDelete(null)}
        titleFa="تأیید حذف دعا"
        actions={
          <>
            <button
              type="button"
              onClick={() => setDuaToDelete(null)}
              className="px-4 py-2 text-xs sm:text-sm font-semibold text-secondary-theme hover:bg-surface-elevated rounded-xl transition-colors"
            >
              انصراف
            </button>
            <button
              type="button"
              onClick={() => {
                if (duaToDelete) {
                  confirmDeleteDua(duaToDelete);
                  setDuaToDelete(null);
                }
              }}
              className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-xl transition-colors shadow-xs"
            >
              حذف دعا
            </button>
          </>
        }
      >
        <p className="text-right py-2 text-primary-theme">
          آیا از حذف دعای <span className="font-bold text-purple-600 dark:text-purple-400">«{duaToDelete?.title}»</span> اطمینان دارید؟
        </p>
      </Dialog>

      {/* Reading View Overlay */}
      {readingDua && (
        <DuaReadingView
          dua={readingDua}
          onClose={() => setSearchParams({}, { replace: true })}
          onEdit={(d) => { setEditingDua(d); setIsAddEditModalOpen(true); }}
          onDelete={handleDeleteDua}
          onToggleFavorite={handleToggleFavorite}
        />
      )}

      {/* Granular Restore Default Content Modal */}
      <RestoreDefaultModal
        isOpen={isRestoreModalOpen}
        onClose={() => setIsRestoreModalOpen(false)}
        initialSelections={{ duas: true, ahkam: false, dhikrs: false }}
        onSuccess={(msg) => onShowToast(msg, 'success')}
        onError={(msg) => onShowToast(msg, 'error')}
      />
    </div>
  );
};
