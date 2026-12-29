import { Portal } from "../components/Portal";
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAppNavigate } from '../components/PageTransition';
import { motion, AnimatePresence } from 'motion/react';
import { PageHeader } from '../components/PageHeader';
import { SearchField } from '../components/SearchField';
import { EducationContentRecord, EducationTagRecord } from '../types/db';
import { EducationService } from '../services/educationService';
import { EducationCard } from '../components/education/EducationCard';
import { EducationReadingView } from '../components/education/EducationReadingView';
import { EducationFormModal } from '../components/education/EducationFormModal';
import { TagManagerModal } from '../components/education/TagManagerModal';
import { Dialog } from '../components/Dialog';
import { Plus, Tag as TagIcon, BookOpen, SlidersHorizontal, FileText, SearchX, Star } from 'lucide-react';
import { ToastAction, ToastType } from '../hooks/useToast';
import { useMobileStickyScroll } from '../hooks/useMobileStickyScroll';
import { usePendingChanges } from '../context/PendingChangesContext';
import { ResetService } from '../services/resetService';
import { RestoreDefaultModal } from '../components/RestoreDefaultModal';
import { RotateCcw } from 'lucide-react';

interface EducationPageProps {
  onShowToast?: (message: string, type?: ToastType, duration?: number, action?: ToastAction) => void;
}

// Helper to normalize Persian characters for seamless search
const normalizePersian = (str: string) => {
  if (!str) return '';
  return str
    .toLowerCase()
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/آ/g, 'ا')
    .replace(/أ/g, 'ا')
    .replace(/إ/g, 'ا')
    .trim();
};

export const EducationPage: React.FC<EducationPageProps> = ({ onShowToast }) => {
  const isStickyVisible = useMobileStickyScroll();
  const navigate = useAppNavigate();
  const { addChange } = usePendingChanges();
  const [searchParams, setSearchParams] = useSearchParams();
  const articleId = searchParams.get('article');

  const [contents, setContents] = useState<EducationContentRecord[]>([]);
  const [tags, setTags] = useState<EducationTagRecord[]>([]);
  const [tagUsageCounts, setTagUsageCounts] = useState<Record<string, number>>({});

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string>('همه');

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<EducationContentRecord | null>(null);

  const [isTagModalOpen, setIsTagModalOpen] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<EducationContentRecord | null>(null);
  const [loading, setLoading] = useState(true);

  // Derived active reading item based on URL article search param
  const activeReadingItem = useMemo(() => {
    if (!articleId) return null;
    return contents.find((c) => c.id === Number(articleId)) || null;
  }, [contents, articleId]);

  // Load contents and tags from DB
  const loadData = async () => {
    try {
      const allContents = await EducationService.getAllContents();
      const allTags = await EducationService.getAllTags();
      const usage = await EducationService.getTagUsageCounts();

      setContents(allContents);
      setTags(allTags);
      setTagUsageCounts(usage);
    } catch (err) {
      console.error('Error loading education data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();

    const handleReset = () => {
      loadData();
    };

    window.addEventListener('mihrab_data_reset', handleReset);
    window.addEventListener('storage', handleReset);
    return () => {
      window.removeEventListener('mihrab_data_reset', handleReset);
      window.removeEventListener('storage', handleReset);
    };
  }, []);

  // Filtered contents based on search query and selected tag
  const filteredContents = useMemo(() => {
    const q = normalizePersian(searchQuery);

    return contents.filter((item) => {
      // 1. Tag Filter
      if (selectedTag === 'starred') {
        if (!item.isFavorite) {
          return false;
        }
      } else if (selectedTag !== 'همه') {
        if (!item.tags || !item.tags.includes(selectedTag)) {
          return false;
        }
      }

      // 2. Search Query Filter across title, text, tags, source
      if (q) {
        const titleMatch = normalizePersian(item.title).includes(q);
        const textMatch = normalizePersian(item.text).includes(q);
        const sourceMatch = item.source ? normalizePersian(item.source).includes(q) : false;
        const tagMatch = item.tags ? item.tags.some(t => normalizePersian(t).includes(q)) : false;

        return titleMatch || textMatch || sourceMatch || tagMatch;
      }

      return true;
    });
  }, [contents, searchQuery, selectedTag]);

  // Handle Add or Edit Content
  const handleSaveContent = async (data: {
    title: string;
    text: string;
    tags: string[];
    source?: string;
  }) => {
    if (editingItem && editingItem.id) {
      await EducationService.updateContent(editingItem.id, data);
      addChange(`ویرایش مطلب "${data.title}"`, 'education', 'update');
      if (onShowToast) onShowToast('مطلب با موفقیت بروزرسانی شد', 'success');
    } else {
      await EducationService.addContent(data);
      addChange(`ایجاد مطلب جدید "${data.title}"`, 'education', 'create');
      if (onShowToast) onShowToast('مطلب جدید با موفقیت ذخیره شد', 'success');
    }
    setEditingItem(null);
    await loadData();
  };

  // Toggle Favorite Status
  const handleToggleFavorite = async (item: EducationContentRecord) => {
    if (!item.id) return;
    try {
      const isFav = await EducationService.toggleFavorite(item.id);
      addChange(isFav ? `افزودن مطلب "${item.title}" به نشان‌شده‌ها` : `حذف مطلب "${item.title}" از نشان‌شده‌ها`, 'education', 'update');
      await loadData();
      if (onShowToast) {
        onShowToast(
          isFav ? 'به نشان‌شده‌ها اضافه شد' : 'از نشان‌شده‌ها حذف شد',
          'success'
        );
      }
    } catch (err) {
      console.error('Error toggling favorite:', err);
    }
  };

  // Confirm and delete item with undo toast
  const confirmDeleteContent = async (item: EducationContentRecord) => {
    if (!item.id) return;

    try {
      await EducationService.deleteContent(item.id);
      addChange(`حذف مطلب "${item.title}"`, 'education', 'delete');

      // If viewing reading page, exit reading view
      if (activeReadingItem?.id === item.id) {
        setSearchParams({}, { replace: true });
      }

      await loadData();

      // Show Toast with Undo ("بازگردانی")
      if (onShowToast) {
        onShowToast('مطلب حذف شد', 'info', 5000, {
          label: 'بازگردانی',
          onClick: async () => {
            await EducationService.restoreContent(item);
            addChange(`بازگردانی مطلب "${item.title}"`, 'education', 'create');
            await loadData();
            if (onShowToast) onShowToast('مطلب بازگردانده شد', 'success');
          },
        });
      }
    } catch (err) {
      console.error('Error deleting content:', err);
      if (onShowToast) onShowToast('خطا در حذف مطلب', 'error');
    }
  };

  const handleDeleteContent = (item: EducationContentRecord) => {
    setItemToDelete(item);
  };

  // Tag Management handlers
  const handleAddTag = async (name: string): Promise<EducationTagRecord> => {
    const tagRecord = await EducationService.addTag(name);
    await loadData();
    return tagRecord;
  };

  const handleRenameTag = async (oldName: string, newName: string) => {
    await EducationService.renameTag(oldName, newName);
    if (selectedTag === oldName) {
      setSelectedTag(newName);
    }
    await loadData();
  };

  const handleDeleteTag = async (tagName: string) => {
    await EducationService.deleteTag(tagName);
    if (selectedTag === tagName) {
      setSelectedTag('همه');
    }
    await loadData();
  };

  // Restore Default Content Modal State
  const [isRestoreModalOpen, setIsRestoreModalOpen] = useState(false);
  const handleRestoreDefaults = () => {
    setIsRestoreModalOpen(true);
  };

  // Open Form for Adding New Content
  const handleOpenAddForm = () => {
    setEditingItem(null);
    setIsFormOpen(true);
  };

  // Open Form for Editing Existing Content
  const handleOpenEditForm = (item: EducationContentRecord) => {
    setEditingItem(item);
    setIsFormOpen(true);
  };

  return (
    <div className="relative min-h-screen space-y-5 pb-20" dir="rtl">
      {/* Header */}
      <PageHeader
        titleFa="آموزش و احکام"
        subtitleFa="کتابخانه مطالب آموزشی و احکام شرعی"
        showBack
        onBackClick={() => navigate('/')}
        centered
      />

      {/* Live Search Field */}
      <div>
        <SearchField
          value={searchQuery}
          onChange={setSearchQuery}
          placeholderFa="جستجو در عنوان، متن، تگ‌ها و منابع..."
        />
      </div>

      {/* Tag Filters Row + Tag Management Action */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-hide -mx-4 px-4">
        {/* Tag Management Button */}
        <button
          type="button"
          onClick={() => setIsTagModalOpen(true)}
          className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-surface-elevated/80 text-secondary-theme hover:text-primary-theme hover:bg-surface-elevated border border-neutral-200/80 dark:border-neutral-800 transition-all flex items-center gap-1.5 shrink-0"
          title="مدیریت تگ‌ها"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
          <span className="hidden sm:inline">مدیریت تگ‌ها</span>
        </button>

        {/* Vertical Divider */}
        <div className="w-px h-5 bg-neutral-200 dark:bg-neutral-700 shrink-0 mx-1" />

        {/* Starred Filter Button (Icon only) */}
        <button
          type="button"
          onClick={() => setSelectedTag(selectedTag === 'starred' ? 'همه' : 'starred')}
          className={`px-2.5 py-1.5 rounded-full text-xs font-semibold transition-all shrink-0 border flex items-center justify-center cursor-pointer ${
            selectedTag === 'starred'
              ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
              : 'bg-surface-card text-amber-600 dark:text-amber-400 border-neutral-200/80 dark:border-neutral-800 hover:border-amber-300 dark:hover:border-amber-700'
          }`}
          title="نشان‌شده‌ها (ستاره‌دار)"
          aria-label="نشان‌شده‌ها (ستاره‌دار)"
        >
          <Star className={`w-3.5 h-3.5 ${selectedTag === 'starred' ? 'fill-white' : 'fill-amber-500/20'}`} />
        </button>

        {/* Scrollable Filter Chips */}
        <button
          type="button"
          onClick={() => setSelectedTag('همه')}
          className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all shrink-0 border cursor-pointer ${
            selectedTag === 'همه'
              ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
              : 'bg-surface-card text-secondary-theme border-neutral-200/80 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700'
          }`}
        >
          همه
        </button>

        {tags.map((tag) => {
          const isSelected = selectedTag === tag.name;
          return (
            <button
              key={tag.id || tag.name}
              type="button"
              onClick={() => setSelectedTag(tag.name)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all shrink-0 border cursor-pointer ${
                isSelected
                  ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                  : 'bg-surface-card text-secondary-theme border-neutral-200/80 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700'
              }`}
            >
              {tag.name}
            </button>
          );
        })}
      </div>

      {/* Main Content Grid / Empty States */}
      {loading ? (
        <div className="py-12 text-center text-secondary-theme text-xs animate-pulse">
          در حال بارگذاری مطالب...
        </div>
      ) : filteredContents.length > 0 ? (
        /* Responsive Grid Layout: 1 col mobile, 2 col md, 3 col lg tablet landscape */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
          {filteredContents.map((item) => (
            <EducationCard
              key={item.id}
              item={item}
              onSelect={(selectedItem) => {
                if (selectedItem.id) {
                  setSearchParams({ article: selectedItem.id.toString() });
                }
              }}
              onDelete={handleDeleteContent}
            />
          ))}
        </div>
      ) : (
        /* Clean Empty States */
        <div className="bg-surface-card border border-neutral-200/80 dark:border-neutral-800 rounded-3xl p-8 sm:p-12 text-center max-w-md mx-auto space-y-4 my-6">
          <div className="w-12 h-12 rounded-2xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto">
            {searchQuery ? (
              <SearchX className="w-6 h-6" />
            ) : selectedTag === 'starred' ? (
              <Star className="w-6 h-6 text-amber-500 fill-amber-500/20" />
            ) : selectedTag !== 'همه' ? (
              <TagIcon className="w-6 h-6" />
            ) : (
              <FileText className="w-6 h-6" />
            )}
          </div>

          <div className="space-y-1">
            <h3 className="text-base font-bold text-primary-theme">
              {searchQuery
                ? 'مطلبی پیدا نشد'
                : selectedTag === 'starred'
                ? 'هیچ مطلبی در لیست ستاره‌دار وجود ندارد'
                : selectedTag !== 'همه'
                ? `هیچ مطلبی با تگ «${selectedTag}» یافت نشد`
                : 'هنوز مطلبی اضافه نشده'}
            </h3>
            <p className="text-xs text-secondary-theme leading-relaxed">
              {searchQuery
                ? 'عبارت دیگری را جستجو کنید یا فیلترها را تغییر دهید.'
                : selectedTag === 'starred'
                ? 'می‌توانید با انتخاب آیکون ستاره در صفحه خواندن هر مطلب، آن را به این لیست اضافه کنید.'
                : selectedTag !== 'همه'
                ? 'می‌توانید تگ دیگری را انتخاب کرده یا مطلب جدیدی اضافه کنید.'
                : 'با استفاده از دکمه افزودن مطلب، اولین آموزش یا حکم شرعی را ثبت کنید.'}
            </p>
          </div>

          {selectedTag === 'همه' && !searchQuery && (
            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={handleOpenAddForm}
                className="w-full sm:w-auto px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-2xl shadow-md transition-all active:scale-95 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                افزودن مطلب جدید
              </button>
              <button
                type="button"
                onClick={handleRestoreDefaults}
                className="w-full sm:w-auto px-4 py-2.5 bg-surface-elevated hover:bg-neutral-200 dark:hover:bg-neutral-800 text-secondary-theme hover:text-primary-theme text-xs font-semibold rounded-2xl border border-theme transition-all active:scale-95 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                بارگذاری احکام پیش‌فرض
              </button>
            </div>
          )}
        </div>
      )}

      {/* Floating Action Button (FAB) for Adding New Content */}
      <Portal>
        <button
          type="button"
          onClick={handleOpenAddForm}
          aria-label="افزودن مطلب جدید"
          title="افزودن مطلب جدید"
          className={`fixed bottom-5 left-4 sm:bottom-6 sm:left-6 z-30 w-12 h-12 sm:w-14 sm:h-14 bg-blue-600 hover:bg-blue-700 text-white rounded-full shadow-lg shadow-blue-600/30 hover:shadow-xl transition-all duration-300 ease-in-out active:scale-90 flex items-center justify-center shrink-0 ${
            isStickyVisible ? 'translate-y-0 opacity-100 pointer-events-auto' : 'translate-y-[150%] opacity-0 pointer-events-none'
          }`}
        >
          <Plus className="w-6 h-6 sm:w-7 sm:h-7 stroke-[2.5]" />
        </button>
      </Portal>

      {/* Reading View Overlay */}
      {activeReadingItem && (
        <EducationReadingView
          item={activeReadingItem}
          onBack={() => setSearchParams({}, { replace: true })}
          onEdit={(item) => handleOpenEditForm(item)}
          onDelete={(item) => handleDeleteContent(item)}
          onToggleFavorite={(item) => handleToggleFavorite(item)}
          onShowToast={(msg, type) => onShowToast && onShowToast(msg, type)}
        />
      )}

      {/* Add / Edit Form Modal */}
      <EducationFormModal
        isOpen={isFormOpen}
        onClose={() => {
          setIsFormOpen(false);
          setEditingItem(null);
        }}
        onSave={handleSaveContent}
        initialData={editingItem}
        availableTags={tags}
        onAddNewTag={handleAddTag}
      />

      {/* Tag Manager Modal */}
      <TagManagerModal
        isOpen={isTagModalOpen}
        onClose={() => setIsTagModalOpen(false)}
        tags={tags}
        tagUsageCounts={tagUsageCounts}
        onAddTag={handleAddTag}
        onRenameTag={handleRenameTag}
        onDeleteTag={handleDeleteTag}
        onSelectTagFilter={(tagName) => setSelectedTag(tagName)}
      />

      {/* Delete Confirmation Dialog */}
      <Dialog
        isOpen={!!itemToDelete}
        onClose={() => setItemToDelete(null)}
        titleFa="تأیید حذف مطلب"
        actions={
          <>
            <button
              type="button"
              onClick={() => setItemToDelete(null)}
              className="px-4 py-2 text-xs sm:text-sm font-semibold text-secondary-theme hover:bg-surface-elevated rounded-xl transition-colors"
            >
              انصراف
            </button>
            <button
              type="button"
              onClick={() => {
                if (itemToDelete) {
                  confirmDeleteContent(itemToDelete);
                  setItemToDelete(null);
                }
              }}
              className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-xl transition-colors shadow-xs"
            >
              حذف مطلب
            </button>
          </>
        }
      >
        <p className="text-right py-2 text-primary-theme">
          آیا از حذف مطلب <span className="font-bold text-blue-600 dark:text-blue-400">«{itemToDelete?.title}»</span> اطمینان دارید؟
        </p>
      </Dialog>

      {/* Granular Restore Default Content Modal */}
      <RestoreDefaultModal
        isOpen={isRestoreModalOpen}
        onClose={() => {
          setIsRestoreModalOpen(false);
          loadData();
        }}
        initialSelections={{ duas: false, ahkam: true, dhikrs: false }}
        onSuccess={(msg) => {
          if (onShowToast) onShowToast(msg, 'success');
          loadData();
        }}
        onError={(msg) => {
          if (onShowToast) onShowToast(msg, 'error');
        }}
      />
    </div>
  );
};
