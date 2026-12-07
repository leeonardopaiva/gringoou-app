import React, { useCallback, useEffect, useState } from 'react';
import { EmptyNotice } from '@/components/ui/EmptyNotice';
import { useRef } from 'react';
import { flushSync } from 'react-dom';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Copy, ExternalLink, Plus, Send, Share2, UserPlus } from 'lucide-react';
import CommunityComposer from '@/components/community/CommunityComposer';
import FeedPostCard from '@/components/community/FeedPostCard';
import type { ComposerMode } from '@/components/community/utils';
import { isYoutubeUrl } from '@/components/community/utils';
import { useToast } from '@/components/feedback/ToastProvider';
import { useIntersectionTrigger } from '@/hooks/useIntersectionTrigger';
import { useRegionBanners } from '@/hooks/useRegionContent';
import { Button } from '@/components/ui/Button';
import { normalizeUrlFieldValue } from '@/lib/forms/validation';
import { loadRegionCommunityPosts } from '@/lib/content-api';
import { trackAnalyticsEvent } from '@/lib/analytics';
import type { BannerAd, PersonaMode, Post, ProfessionalProfileIdentity, ReferralSummary, User } from '@/types';
import type { CommunityInitialData } from '@/lib/content-contracts';
import { ViewableAdSlot } from '@/components/ads/ViewableAdSlot';
import { BannerImage } from '@/components/ads/BannerImage';
import { BANNER_MIN_WIDTH_PX } from '@/lib/banner-format';
import { ContentColumn } from '@/components/ui/ContentColumn';
import { CompactActionCard } from '@/components/ui/CompactActionCard';
import { FeedCard } from '@/components/ui/FeedCard';
import { SubHeader } from '@/components/ui/SubHeader';
import PageHeader from '@/components/navigation/PageHeader';
import { DEFAULT_AVATAR_URL, handleAvatarError } from '@/lib/avatar';
import { onContentUpdated } from '@/lib/content-refresh';
import { withUtm } from '@/lib/utm-client';
import { isValidHttpUrl } from '@/lib/url';
import { getUserErrorMessage, sanitizeUserMessage } from '@/lib/user-error';
import { useLanguage } from '@/components/i18n/LanguageProvider';

const getPostTimestamp = (post: Post) => new Date(post.createdAt).getTime() || 0;

const FEED_FILTER_OPTIONS = [
  { id: 'recent', label: 'Recentes' },
  { id: 'mine', label: 'Meus posts' },
  { id: 'saved', label: 'Salvos' },
] as const;

const Community: React.FC<{
  user: User;
  personaMode?: PersonaMode;
  professionalIdentity?: ProfessionalProfileIdentity | null;
  initialData?: CommunityInitialData;
}> = ({ user, personaMode = 'personal', professionalIdentity = null, initialData }) => {
  const { tx } = useLanguage();
  const { showToast } = useToast();
  const searchParams = useSearchParams();
  const targetPostId = searchParams?.get('post');
  const shouldOpenComposer = searchParams?.get('compose') === '1';
  const [composerMode, setComposerMode] = useState<ComposerMode>('text');
  const [postContent, setPostContent] = useState('');
  const [postImageUrl, setPostImageUrl] = useState('');
  const [postExternalUrl, setPostExternalUrl] = useState('');
  const [isComposerExpanded, setIsComposerExpanded] = useState(false);
  const [postPersonaMode, setPostPersonaMode] = useState<PersonaMode>(
    personaMode === 'professional' ? 'professional' : 'personal',
  );
  const [submittingBannerId, setSubmittingBannerId] = useState<string | null>(null);
  const [posts, setPosts] = useState<Post[]>(initialData?.posts ?? []);
  const [postsLoading, setPostsLoading] = useState(!initialData);
  const [loadingMorePosts, setLoadingMorePosts] = useState(false);
  const [postsHasMore, setPostsHasMore] = useState(initialData?.hasMore ?? true);
  const [postsNextOffset, setPostsNextOffset] = useState(initialData?.nextOffset ?? 0);
  const [postsNextCursor, setPostsNextCursor] = useState<string | null>(initialData?.nextCursor ?? null);
  const [feedFilter, setFeedFilter] = useState<'recent' | 'mine' | 'saved'>('recent');
  const initialPageConsumedRef = useRef(false);
  const composerRef = useRef<HTMLDivElement>(null);
  const pendingLikeIdsRef = useRef(new Set<string>());
  const targetPostAutoLoadAttemptsRef = useRef(0);
  const targetPostScrollIdRef = useRef<string | null>(null);
  const [referralSummary, setReferralSummary] = useState<ReferralSummary>({
    referralUrl: null,
    registrationCount: 0,
  });
  const canPostAsProfessional = Boolean(professionalIdentity);
  const isProfessionalMode = postPersonaMode === 'professional' && canPostAsProfessional;
  const composerAvatar =
    isProfessionalMode && professionalIdentity?.imageUrl ? professionalIdentity.imageUrl : user.avatar;
  const composerHref =
    isProfessionalMode && professionalIdentity
      ? professionalIdentity.publicPath
      : user.username
        ? `/perfil/${encodeURIComponent(user.username)}`
        : undefined;
  const composerName = isProfessionalMode && professionalIdentity ? professionalIdentity.name : user.name;
  const activeRegionKey = isProfessionalMode
    ? professionalIdentity?.regionKey || user.regionKey || ''
    : user.regionKey || '';
  const [selectedFeedRegionKey, setSelectedFeedRegionKey] = useState<string | null>(activeRegionKey || null);
  const feedRegionKey = selectedFeedRegionKey || activeRegionKey || user.regionKey || null;
  const { data: banners } = useRegionBanners('feed', feedRegionKey);
  const sentinelRef = useIntersectionTrigger(
    () => {
      if (!postsHasMore || postsLoading || loadingMorePosts) {
        return;
      }

      void loadMorePosts();
    },
    { enabled: Boolean(feedRegionKey) && postsHasMore, rootMargin: '0px 0px 240px 0px' },
  );

  useEffect(() => {
    setPostPersonaMode(personaMode === 'professional' ? 'professional' : 'personal');
  }, [personaMode]);

  useEffect(() => {
    setSelectedFeedRegionKey(activeRegionKey || null);
  }, [activeRegionKey]);

  useEffect(() => onContentUpdated((detail) => {
    if (detail.regionKey) setSelectedFeedRegionKey(detail.regionKey);
  }), []);

  const focusComposer = useCallback(() => {
    setIsComposerExpanded(true);
    window.requestAnimationFrame(() => {
      composerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }, []);

  useEffect(() => {
    if (shouldOpenComposer) focusComposer();
  }, [focusComposer, shouldOpenComposer]);

  useEffect(() => {
    if (!isComposerExpanded) return;

    const handleOutsideInteraction = (event: PointerEvent) => {
      const target = event.target as Element | null;
      // Modais (ex.: enquadrar imagem) renderizam em portal, fora do compositor: não contam como clique fora.
      if (target?.closest?.('[role="dialog"]')) return;
      if (composerRef.current && !composerRef.current.contains(event.target as Node)) {
        setIsComposerExpanded(false);
      }
    };

    document.addEventListener('pointerdown', handleOutsideInteraction, true);
    return () => document.removeEventListener('pointerdown', handleOutsideInteraction, true);
  }, [isComposerExpanded]);


  const loadPostsPage = useCallback(
    async ({ offset, cursor, replace }: { offset: number; cursor?: string | null; replace: boolean }) => {
      if (!feedRegionKey) {
        setPosts([]);
        setPostsLoading(false);
        setLoadingMorePosts(false);
        setPostsHasMore(false);
        setPostsNextOffset(0);
        setPostsNextCursor(null);
        return;
      }

      if (replace) {
        setPostsLoading(true);
      } else {
        setLoadingMorePosts(true);
      }

      try {
        const payload = await loadRegionCommunityPosts({
          regionKey: feedRegionKey,
          limit: 5,
          offset,
          cursor: replace ? null : cursor,
        });

        setPosts((current) => (replace ? payload.posts : [...current, ...payload.posts]));
        setPostsHasMore(payload.hasMore);
        setPostsNextOffset(payload.nextOffset);
        setPostsNextCursor(payload.nextCursor);
      } catch (error) {
        console.error('Failed to load community posts:', error);
        if (replace) {
          setPosts([]);
          setPostsHasMore(false);
          setPostsNextOffset(0);
          setPostsNextCursor(null);
        }
      } finally {
        setPostsLoading(false);
        setLoadingMorePosts(false);
      }
    },
    [feedRegionKey],
  );

  const reloadPosts = useCallback(async () => {
    targetPostAutoLoadAttemptsRef.current = 0;
    targetPostScrollIdRef.current = null;
    setPosts([]);
    setPostsHasMore(true);
    setPostsNextOffset(0);
    await loadPostsPage({ offset: 0, cursor: null, replace: true });
  }, [loadPostsPage]);

  const loadMorePosts = useCallback(async () => {
    if (!postsHasMore || postsLoading || loadingMorePosts) {
      return;
    }

    await loadPostsPage({ offset: postsNextOffset, cursor: postsNextCursor, replace: false });
  }, [loadPostsPage, loadingMorePosts, postsHasMore, postsLoading, postsNextCursor, postsNextOffset]);
  useEffect(() => {
    if (!targetPostId) {
      return;
    }

    const targetElement = document.getElementById(`post-${targetPostId}`);

    if (!targetElement) {
      if (
        !postsLoading &&
        postsHasMore &&
        !loadingMorePosts &&
        targetPostAutoLoadAttemptsRef.current < 2
      ) {
        targetPostAutoLoadAttemptsRef.current += 1;
        void loadMorePosts();
      }
      return;
    }

    if (targetPostScrollIdRef.current === targetPostId) {
      return;
    }

    targetPostScrollIdRef.current = targetPostId;

    window.requestAnimationFrame(() => {
      targetElement.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    });
  }, [loadMorePosts, loadingMorePosts, posts, postsHasMore, postsLoading, targetPostId]);


  useEffect(() => {
    if (!initialPageConsumedRef.current && initialData?.regionKey === feedRegionKey) {
      initialPageConsumedRef.current = true;
      return;
    }

    void reloadPosts();
  }, [feedRegionKey, initialData?.regionKey, reloadPosts]);

  useEffect(() => {
    let ignore = false;

    const loadReferralSummary = async () => {
      try {
        const response = await fetch('/api/referrals/summary', { cache: 'no-store' });
        const payload = await response.json().catch(() => null);

        if (!response.ok) {
          throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível carregar seu link de indicação.'));
        }

        if (!ignore) {
          setReferralSummary({
            referralUrl: payload?.referralUrl ?? null,
            registrationCount: Number(payload?.registrationCount ?? 0),
          });
        }
      } catch (error) {
        console.error('Failed to load referral summary:', error);

        if (!ignore) {
          setReferralSummary({
            referralUrl: null,
            registrationCount: 0,
          });
        }
      }
    };

    void loadReferralSummary();

    return () => {
      ignore = true;
    };
  }, []);

  const resetComposer = () => {
    setComposerMode('text');
    setPostContent('');
    setPostImageUrl('');
    setPostExternalUrl('');
    setIsComposerExpanded(false);
  };

  const handleComposerModeChange = (mode: ComposerMode) => {
    setComposerMode(mode);

    if (mode === 'photo' || mode === 'text') {
      setPostExternalUrl('');
    }

    if (mode === 'link' || mode === 'video' || mode === 'text') {
      setPostImageUrl('');
    }
  };

  const handleCopyReferralLink = async () => {
    if (!referralSummary.referralUrl) {
      showToast(tx('Seu link de indicação ainda não está disponível.'), 'error');
      return;
    }

    try {
      await navigator.clipboard.writeText(withUtm('referral_invite', referralSummary.referralUrl));
      showToast(tx('Link de indicação copiado.'), 'success');
    } catch {
      showToast(withUtm('referral_invite', referralSummary.referralUrl), 'info', 5000);
    }
  };

  const handleShareReferralLink = async () => {
    if (!referralSummary.referralUrl) {
      showToast(tx('Seu link de indicação ainda não está disponível.'), 'error');
      return;
    }

    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Gringoou',
          text: 'Entre para a comunidade brasileira no exterior pela Gringoou.',
          url: withUtm('referral_invite', referralSummary.referralUrl),
        });
        return;
      } catch {
        // fallback below
      }
    }

    await handleCopyReferralLink();
  };

  const handlePublish = async () => {
    const normalizedImageUrl = normalizeUrlFieldValue(postImageUrl);
    const normalizedExternalUrl = normalizeUrlFieldValue(postExternalUrl);

    if (composerMode === 'photo' && !normalizedImageUrl) {
      showToast(tx('Adicione uma imagem para publicar uma foto.'), 'error');
      return;
    }

    if (composerMode === 'link') {
      if (!normalizedExternalUrl) {
        showToast(tx('Informe o link externo da publicação.'), 'error');
        return;
      }

      if (!postContent.trim()) {
        showToast(tx('Adicione uma descrição para o link.'), 'error');
        return;
      }
    }

    if (composerMode === 'video') {
      if (!normalizedExternalUrl) {
        showToast(tx('Informe o link do vídeo.'), 'error');
        return;
      }

      if (!isYoutubeUrl(normalizedExternalUrl)) {
        showToast(tx('Por enquanto, o vídeo externo precisa ser um link do YouTube.'), 'error');
        return;
      }
    }

    if (!postContent.trim() && !normalizedImageUrl && !normalizedExternalUrl) {
      showToast(tx('Escreva algo antes de publicar.'), 'error');
      return;
    }

    const content =
      postContent.trim() ||
      (composerMode === 'photo'
        ? 'Compartilhando uma imagem com a comunidade.'
        : composerMode === 'video'
          ? 'Compartilhando um vídeo com a comunidade.'
          : 'Compartilhando algo com a comunidade.');
    const temporaryPostId = `optimistic-post-${crypto.randomUUID()}`;
    const optimisticPost: Post = {
      id: temporaryPostId,
      content,
      imageUrl: normalizedImageUrl || null,
      externalUrl: normalizedExternalUrl || null,
      status: normalizedExternalUrl ? 'PENDING_REVIEW' : 'PUBLISHED',
      createdAt: new Date().toISOString(),
      locationLabel: isProfessionalMode
        ? professionalIdentity?.locationLabel || user.location
        : user.location,
      author: isProfessionalMode && professionalIdentity
        ? {
            id: professionalIdentity.id,
            name: professionalIdentity.name,
            image: professionalIdentity.imageUrl,
          }
        : {
            id: user.id,
            name: user.name,
            username: user.username,
            image: user.avatar,
          },
      authorHref: isProfessionalMode && professionalIdentity
        ? professionalIdentity.publicPath
        : user.username
          ? `/${user.username}`
          : undefined,
      authorType: isProfessionalMode ? 'BUSINESS' : 'USER',
      comments: [],
      likeCount: 0,
      commentCount: 0,
      viewerHasLiked: false,
      likedBy: [],
      canEdit: true,
      canDelete: true,
    };
    const composerSnapshot = {
      mode: composerMode,
      content: postContent,
      imageUrl: postImageUrl,
      externalUrl: postExternalUrl,
    };

    flushSync(() => {
      setPosts((current) => [optimisticPost, ...current]);
      resetComposer();
    });

    try {
      const response = await fetch('/api/community/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content,
          imageUrl: normalizedImageUrl,
          externalUrl: normalizedExternalUrl,
          personaMode: isProfessionalMode ? 'professional' : 'personal',
          businessId: isProfessionalMode ? professionalIdentity?.id : undefined,
        }),
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível publicar agora.'));
      }

      setPosts((current) =>
        current.map((post) => (post.id === temporaryPostId ? payload.post : post)),
      );
    } catch (error) {
      console.error('Failed to publish post:', error);
      setPosts((current) => current.filter((post) => post.id !== temporaryPostId));
      setPostContent((current) => current || composerSnapshot.content);
      setPostImageUrl((current) => current || composerSnapshot.imageUrl);
      setPostExternalUrl((current) => current || composerSnapshot.externalUrl);
      setComposerMode((current) =>
        current === 'text' && !postContent && !postImageUrl && !postExternalUrl
          ? composerSnapshot.mode
          : current,
      );
      showToast(
        getUserErrorMessage(error, 'Não foi possível publicar agora.'),
        'error',
      );
    }
  };

  const handleToggleLike = async (postId: string) => {
    if (pendingLikeIdsRef.current.has(postId)) {
      return;
    }

    const previousPost = posts.find((post) => post.id === postId);

    if (!previousPost) {
      return;
    }

    pendingLikeIdsRef.current.add(postId);
    const nextLiked = !previousPost.viewerHasLiked;

    flushSync(() => {
      setPosts((current) =>
        current.map((post) =>
        post.id === postId
          ? {
              ...post,
              viewerHasLiked: nextLiked,
              likeCount: Math.max(0, post.likeCount + (nextLiked ? 1 : -1)),
              likedBy: nextLiked
                ? [
                    {
                      id: user.id,
                      name: user.name,
                      username: user.username,
                      image: user.avatar,
                    },
                    ...post.likedBy.filter((likedUser) => likedUser.id !== user.id),
                  ].slice(0, 8)
                : post.likedBy.filter((likedUser) => likedUser.id !== user.id),
            }
          : post,
        ),
      );
    });

    try {
      const response = await fetch(`/api/community/posts/${postId}/reactions`, { method: 'POST' });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível curtir o post.'));
      }

      setPosts((current) =>
        current.map((post) =>
          post.id === postId
            ? {
                ...post,
                viewerHasLiked: Boolean(payload.liked),
                likeCount: Number(payload.likeCount),
                likedBy: payload.likedBy,
              }
            : post,
        ),
      );
    } catch (error) {
      console.error('Failed to toggle like:', error);
      setPosts((current) =>
        current.map((post) =>
          post.id === postId
            ? {
                ...post,
                viewerHasLiked: previousPost.viewerHasLiked,
                likeCount: previousPost.likeCount,
                likedBy: previousPost.likedBy,
              }
            : post,
        ),
      );
      showToast(tx('Não foi possível curtir esse post agora.'), 'error');
    } finally {
      pendingLikeIdsRef.current.delete(postId);
    }
  };

  const handlePostPreference = async (postId: string, action: 'save' | 'interest' | 'hide' | 'report' | 'mute') => {
    try {
      const response = await fetch(`/api/community/posts/${postId}/preference`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível atualizar a preferência.'));
      if (action === 'hide' || action === 'mute') {
        setPosts((current) => current.filter((post) => post.id !== postId));
      } else if (action !== 'report') {
        setPosts((current) => current.map((post) => post.id === postId ? {
          ...post,
          viewerHasSaved: action === 'save' ? Boolean(payload?.preference?.isSaved) : post.viewerHasSaved,
          viewerIsInterested: action === 'interest' ? Boolean(payload?.preference?.isInterested) : post.viewerIsInterested,
        } : post));
      }
      showToast(payload?.message ?? (action === 'report' ? 'Publicação reportada.' : 'Preferência atualizada.'), 'success');
    } catch (error) {
      showToast(getUserErrorMessage(error, 'Não foi possível atualizar a preferência.'), 'error');
    }
  };

  const handleComposerKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void handlePublish();
    }
  };

  const handleAddComment = async (postId: string, content: string, parentId?: string) => {
    const normalizedContent = content.trim();
    const temporaryCommentId = `optimistic-${crypto.randomUUID()}`;

    flushSync(() => {
      setPosts((current) =>
        current.map((post) =>
        post.id === postId
          ? {
              ...post,
              commentCount: post.commentCount + 1,
              comments: parentId ? post.comments.map((comment) => comment.id === parentId ? { ...comment, replies: [...(comment.replies || []), { id: temporaryCommentId, parentId, content: normalizedContent, createdAt: new Date().toISOString(), author: { id: user.id, name: user.name, username: user.username, image: user.avatar } }] } : comment) : [
                ...post.comments,
                {
                  id: temporaryCommentId,
                  content: normalizedContent,
                  createdAt: new Date().toISOString(),
                  author: {
                    id: user.id,
                    name: user.name,
                    username: user.username,
                    image: user.avatar,
                  },
                },
              ],
            }
          : post,
        ),
      );
    });

    try {
      const response = await fetch(`/api/community/posts/${postId}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: normalizedContent, parentId }),
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível comentar.'));
      }

      setPosts((current) =>
        current.map((post) =>
          post.id === postId
            ? {
                ...post,
                comments: post.comments.map((comment) =>
                  parentId && comment.id === parentId ? { ...comment, replies: (comment.replies || []).map((reply) => reply.id === temporaryCommentId ? { ...payload.comment, author: { ...payload.comment.author, name: payload.comment.author.name || 'Usuário da comunidade' } } : reply) } : comment.id === temporaryCommentId
                    ? {
                        ...payload.comment,
                        author: {
                          ...payload.comment.author,
                          name: payload.comment.author.name || 'Usuário da comunidade',
                        },
                      }
                    : comment,
                ),
              }
            : post,
        ),
      );
    } catch (error) {
      setPosts((current) =>
        current.map((post) => {
          const hasOptimistic = post.comments.some((comment) => comment.id === temporaryCommentId || comment.replies?.some((reply) => reply.id === temporaryCommentId));
          if (post.id !== postId || !hasOptimistic) {
            return post;
          }

          return {
            ...post,
            commentCount: Math.max(0, post.commentCount - 1),
            comments: post.comments.filter((comment) => comment.id !== temporaryCommentId).map((comment) => ({ ...comment, replies: comment.replies?.filter((reply) => reply.id !== temporaryCommentId) })),
          };
        }),
      );
      showToast(tx('Não foi possível comentar agora.'), 'error');
      throw error;
    }
  };

  const handleUpdatePost = async (
    postId: string,
    content: string,
    imageUrl: string,
    externalUrl: string,
  ) => {
    try {
      const response = await fetch(`/api/community/posts/${postId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content,
          imageUrl: normalizeUrlFieldValue(imageUrl),
          externalUrl: normalizeUrlFieldValue(externalUrl),
        }),
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível atualizar a publicação.'));
      }

      showToast(payload?.message ?? 'Publicação atualizada.', 'success');
      await reloadPosts();
    } catch (error) {
      showToast(
        getUserErrorMessage(error, 'Não foi possível atualizar a publicação.'),
        'error',
      );
      throw error;
    }
  };

  const handleDeletePost = async (postId: string) => {
    try {
      const response = await fetch(`/api/community/posts/${postId}`, { method: 'DELETE' });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível remover a publicação.'));
      }

      showToast(payload?.message ?? 'Publicação removida.', 'success');
      await reloadPosts();
    } catch (error) {
      showToast(
        getUserErrorMessage(error, 'Não foi possível remover a publicação.'),
        'error',
      );
      throw error;
    }
  };

  const handleUpdateComment = async (postId: string, commentId: string, content: string) => {
    try {
      const response = await fetch(`/api/community/posts/${postId}/comments/${commentId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível atualizar o comentário.'));
      }

      showToast(payload?.message ?? 'Comentário atualizado.', 'success');
      await reloadPosts();
    } catch (error) {
      showToast(
        getUserErrorMessage(error, 'Não foi possível atualizar o comentário.'),
        'error',
      );
      throw error;
    }
  };

  const handleDeleteComment = async (postId: string, commentId: string) => {
    try {
      const response = await fetch(`/api/community/posts/${postId}/comments/${commentId}`, {
        method: 'DELETE',
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível remover o comentário.'));
      }

      showToast(payload?.message ?? 'Comentário removido.', 'success');
      await reloadPosts();
    } catch (error) {
      showToast(
        getUserErrorMessage(error, 'Não foi possível remover o comentário.'),
        'error',
      );
      throw error;
    }
  };

  const handleSharePost = async (post: Post) => {
    const postPath = `/community?post=${post.id}`;
    const postUrl =
      withUtm('share_community_post', postPath, { id: post.id });

    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Publicação na Gringoou',
          text: post.content,
          url: postUrl,
        });
        return;
      } catch {
        // fallback below
      }
    }

    try {
      await navigator.clipboard.writeText(postUrl);
      showToast(tx('Link da publicação copiado.'), 'success');
    } catch {
      showToast(postUrl, 'info', 5000);
    }
  };

  const handleBannerLinkClick = (banner: BannerAd) => {
    if (!banner.targetUrl || !isValidHttpUrl(banner.targetUrl)) {
      showToast(tx('Esse banner ainda não tem um link configurado.'), 'error');
      return;
    }

    trackAnalyticsEvent({
      type: 'banner_click',
      targetType: 'banner',
      targetKey: banner.id,
      label: banner.name,
      sourcePath: '/community',
      sourceSection: 'community_feed_banner',
      regionKey: user.regionKey,
    });

    window.open(withUtm('paid_banner_cta', banner.targetUrl, { id: banner.id, campanha: banner.name, posicao: banner.placement }), '_blank', 'noopener,noreferrer');
  };

  const handleBannerRegistration = async (banner: BannerAd) => {
    setSubmittingBannerId(banner.id);

    try {
      const response = await fetch(`/api/banners/${banner.id}/registration`, {
        method: 'POST',
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível registrar seu interesse.'));
      }

      showToast(payload?.message ?? 'Cadastro registrado.', 'success');
    } catch (error) {
      showToast(
        getUserErrorMessage(error, 'Não foi possível registrar seu interesse.'),
        'error',
      );
    } finally {
      setSubmittingBannerId(null);
    }
  };

  const displayedPosts = [...posts].sort(
    (left, right) => getPostTimestamp(right) - getPostTimestamp(left),
  );
  const filteredPosts = displayedPosts.filter(
    (post) =>
      feedFilter === 'recent' ||
      (feedFilter === 'mine' && post.author.id === user.id) ||
      (feedFilter === 'saved' && post.viewerHasSaved),
  );
  const feedBanners = feedFilter === 'recent' ? banners.slice(0, 2) : [];
  const firstBannerIndex = Math.min(2, Math.max(filteredPosts.length - 1, 0));
  const secondBannerIndex = Math.min(9, Math.max(filteredPosts.length - 1, 0));
  const getBannerAfterPost = (postIndex: number) => {
    if (postIndex === firstBannerIndex) {
      return feedBanners[0] ?? null;
    }

    if (postIndex === secondBannerIndex && secondBannerIndex !== firstBannerIndex) {
      return feedBanners[1] ?? null;
    }

    return null;
  };

  return (
    <ContentColumn size="compact" className="animate-in space-y-3 pb-20 fade-in duration-500">
      <PageHeader title={tx('Comunidade')} backHref="/home" />
      <div className="flex flex-col gap-3">
      <div ref={composerRef} className="order-2">
        {isComposerExpanded ? (
          <div className="animate-in fade-in slide-in-from-top-1 duration-200">
            <CommunityComposer.Root>
              <CommunityComposer.AuthorSwitch
                value={postPersonaMode}
                onChange={setPostPersonaMode}
                personalName={user.name}
                professionalName={professionalIdentity?.name}
                professionalDisabled={!canPostAsProfessional}
              />
              <CommunityComposer.Editor
                avatar={composerAvatar}
                avatarHref={composerHref}
                value={postContent}
                onChange={setPostContent}
                onKeyDown={handleComposerKeyDown}
                autoFocus
                placeholder={
                  composerMode === 'link'
                    ? tx('Adicione uma descrição para o link...')
                    : composerMode === 'video'
                      ? tx('Adicione um contexto para o vídeo...')
                      : isProfessionalMode
                        ? `${tx('Publique como')} ${composerName}...`
                        : tx('No que você está pensando?')
                }
              />
              <CommunityComposer.MediaField
                mode={composerMode}
                imageUrl={postImageUrl}
                externalUrl={postExternalUrl}
                onImageChange={setPostImageUrl}
                onExternalChange={setPostExternalUrl}
              />
              <CommunityComposer.Actions
                mode={composerMode}
                onModeChange={handleComposerModeChange}
                onPublish={handlePublish}
              />
            </CommunityComposer.Root>
          </div>
        ) : (
          <div className="animate-in fade-in duration-200">
            <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-surface p-2 shadow-sm">
              {composerHref ? (
                <Link href={composerHref} aria-label={`${tx('Abrir perfil de')} ${composerName}`} className="shrink-0">
                  <img src={composerAvatar} alt="" className="h-9 w-9 rounded-full object-cover" onError={handleAvatarError} />
                </Link>
              ) : (
                <img src={composerAvatar} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" onError={handleAvatarError} />
              )}
              <button
                type="button"
                onClick={() => setIsComposerExpanded(true)}
                className="h-11 min-w-0 flex-1 truncate rounded-full bg-slate-100 px-4 text-left text-sm text-slate-500 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-200"
                aria-label={`${tx('Criar publicação como')} ${composerName}`}
              >
                {postContent.trim() || `${tx('Publique como')} ${composerName}...`}
              </button>
              {/* Botão com texto, desativado enquanto não há conteúdo, e em azul-marinho para não se confundir com o botão azul da IA na busca. */}
              <Button
                size="sm"
                variant="dark"
                iconLeft={<Send size={16} aria-hidden="true" />}
                disabled={!(postContent.trim() || postImageUrl || postExternalUrl)}
                aria-label={tx('Publicar rascunho')}
                onClick={() => void handlePublish()}
                className="shrink-0"
              >
                {tx('Publicar')}
              </Button>
            </div>
          </div>
        )}
      </div>

      <div className="hidden" aria-hidden="true">
        <div className="hidden" aria-hidden="true">
          <div className="flex items-center gap-3 rounded-2xl border border-brand-100 bg-brand-50/60 px-4 py-3 text-foreground">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface text-brand-500">
              <UserPlus size={19} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-caption font-bold uppercase tracking-wide text-brand-600">{tx('Faça parte do Gringoou!')}</p>
              <p className="mt-0.5 text-body-sm font-semibold leading-snug">{tx('Convide amigos para fortalecer a comunidade.')}</p>
              <p className="mt-1 text-caption text-muted-foreground">{referralSummary.registrationCount} {tx('indicações confirmadas')}</p>
            </div>
            <div className="flex shrink-0 gap-1">
              <Button iconOnly size="xs" variant="ghost" aria-label={tx('Copiar link de indicação')} onClick={() => void handleCopyReferralLink()}>
                <Copy size={15} aria-hidden="true" />
              </Button>
              <Button iconOnly size="xs" variant="primary" aria-label={tx('Compartilhar indicação')} onClick={() => void handleShareReferralLink()}>
                <Share2 size={15} aria-hidden="true" />
              </Button>
            </div>
          </div>
        </div>

        <div className="flex min-h-12 items-center gap-2 rounded-xl bg-gradient-to-br from-brand-500 via-[#0878e8] to-[#075bb8] px-3 py-2 text-white shadow-[0_8px_22px_rgba(0,134,255,0.18)]">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface text-brand-500">
            <UserPlus size={16} aria-hidden="true" />
          </span>
          <span className="shrink-0 text-sm font-extrabold tabular-nums" aria-label={`${referralSummary.registrationCount} ${tx('indicações confirmadas')}`}>
            {referralSummary.registrationCount}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-bold text-white">{tx('Convide amigos para o Gringoou')}</p>
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            <Button iconOnly size="xs" variant="ghost" className="!text-white hover:!bg-white/10" aria-label={tx('Copiar link de indicação')} onClick={() => void handleCopyReferralLink()}>
              <Copy size={14} aria-hidden="true" />
            </Button>
            <Button iconOnly size="xs" variant="primary" className="!bg-surface !text-brand-600" aria-label={tx('Compartilhar indicação')} onClick={() => void handleShareReferralLink()}>
              <Share2 size={14} aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>
      </div>

      <SubHeader
        tabsLabel={tx('Publicações')}
        tabs={[...FEED_FILTER_OPTIONS]}
        activeTab={feedFilter}
        onTabChange={(value) => setFeedFilter(value as typeof feedFilter)}
      />

      <div className="space-y-3">
        {displayedPosts.length === 0 && !postsLoading ? (
          <EmptyNotice
            icon="posts"
            title={tx('Ninguém publicou por aqui ainda')}
            description={tx('Seja a primeira pessoa da sua região a compartilhar algo.')}
            action={<Button size="sm" iconLeft={<Plus size={16} aria-hidden="true" />} onClick={() => { setIsComposerExpanded(true); composerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>{tx('Publique o seu primeiro post')}</Button>}
          />
        ) : null}
        {filteredPosts.map((post, index) => {
          const banner = getBannerAfterPost(index);

          return (
            <React.Fragment key={post.id}>
              <div id={`post-${post.id}`} className={targetPostId === post.id ? 'scroll-mt-24 rounded-card ring-2 ring-brand-200' : 'scroll-mt-24'}>
                <FeedPostCard
                  post={post}
                  onToggleLike={() => handleToggleLike(post.id)}
                  onAddComment={(content, parentId) => handleAddComment(post.id, content, parentId)}
                  onUpdatePost={(content, imageUrl, externalUrl) =>
                    handleUpdatePost(post.id, content, imageUrl, externalUrl)
                  }
                  onDeletePost={() => handleDeletePost(post.id)}
                  onUpdateComment={(commentId, content) =>
                    handleUpdateComment(post.id, commentId, content)
                  }
                  onDeleteComment={(commentId) => handleDeleteComment(post.id, commentId)}
                  onSharePost={() => handleSharePost(post)}
                  onPostPreference={(action) => void handlePostPreference(post.id, action)}
                />
              </div>
              {index === 4 ? (
                <ReferralInviteCard
                  registrationCount={referralSummary.registrationCount}
                  onCopy={() => void handleCopyReferralLink()}
                  onShare={() => void handleShareReferralLink()}
                />
              ) : null}
              {banner ? (
                <FeedBannerCard
                  banner={banner}
                  submitting={submittingBannerId === banner.id}
                  onOpen={() => handleBannerLinkClick(banner)}
                  onRegister={() => void handleBannerRegistration(banner)}
                />
              ) : null}
            </React.Fragment>
          );
        })}
        {postsLoading ? (
          <div className="space-y-3" aria-label={tx('Carregando publicações')}>
            <CommunityFeedSkeleton />
            <CommunityFeedSkeleton />
            <CommunityFeedSkeleton />
          </div>
        ) : null}
        {loadingMorePosts ? (
          <CommunityFeedSkeleton compact />
        ) : null}
        {postsHasMore ? <div ref={sentinelRef} className="h-1" aria-hidden="true" /> : null}
      </div>
    </ContentColumn>
  );
};

const CommunityFeedSkeleton: React.FC<{ compact?: boolean }> = ({ compact = false }) => (
  <div className="animate-pulse overflow-hidden rounded-card border border-slate-200/80 bg-surface p-4" aria-hidden="true">
    <div className="flex items-center gap-3">
      <div className="h-10 w-10 rounded-full bg-slate-200" />
      <div className="flex-1 space-y-2">
        <div className="h-3 w-2/5 rounded-full bg-slate-200" />
        <div className="h-2.5 w-1/4 rounded-full bg-slate-100" />
      </div>
    </div>
    <div className="mt-4 space-y-2">
      <div className="h-3 w-full rounded-full bg-slate-100" />
      <div className="h-3 w-4/5 rounded-full bg-slate-100" />
    </div>
    {!compact ? <div className="mt-4 aspect-[16/8] rounded-2xl bg-slate-100" /> : null}
  </div>
);

const ReferralInviteCard: React.FC<{
  registrationCount: number;
  onCopy: () => void;
  onShare: () => void;
}> = ({ registrationCount, onCopy, onShare }) => {
  const { tx } = useLanguage();
  return (
  <CompactActionCard icon={<UserPlus size={16} aria-hidden="true" />} eyebrow={`${registrationCount} ${tx('indicações confirmadas')}`} title={tx('Convide amigos para o Gringoou')} trailing={<>
      <Button iconOnly size="xs" variant="ghost" className="!text-white hover:!bg-white/10" aria-label={tx('Copiar link de indicação')} onClick={onCopy}>
        <Copy size={14} aria-hidden="true" />
      </Button>
      <Button iconOnly size="xs" variant="primary" className="!bg-surface !text-brand-600" aria-label={tx('Compartilhar indicação')} onClick={onShare}>
        <Share2 size={14} aria-hidden="true" />
      </Button>
    </>} />
);
};

const FeedBannerCard: React.FC<{
  banner: BannerAd;
  submitting: boolean;
  onOpen: () => void;
  onRegister: () => void;
}> = ({ banner, submitting, onOpen, onRegister }) => {
  const { tx } = useLanguage();
  return (
  <ViewableAdSlot banner={banner} placement="FEED">
    <FeedCard.Root variant="sponsored" style={{ minWidth: BANNER_MIN_WIDTH_PX }}>
      <FeedCard.Header
        avatarUrl={banner.advertiserLogoUrl || DEFAULT_AVATAR_URL}
        avatarAlt={banner.advertiserName || banner.name}
        title={banner.advertiserName || banner.name}
        subtitle={banner.regionLabel || tx('Toda a comunidade')}
        badge={<FeedCard.SponsoredBadge />}
        onAvatarError={handleAvatarError}
      />
      {banner.description ? <FeedCard.Content text={banner.description} /> : null}
      <BannerImage src={banner.imageUrl} alt={banner.headline || banner.name} placement="FEED" />
      <FeedCard.Headline>{banner.headline || banner.name}</FeedCard.Headline>
      <div className="px-5 pb-4 pt-3">
        {banner.type === 'REGISTRATION' ? (
          <FeedCard.CTA onClick={onRegister} disabled={submitting}>
            <UserPlus size={17} className="mr-2" />
            {submitting ? tx('Registrando...') : banner.ctaLabel || tx('Tenho interesse')}
          </FeedCard.CTA>
        ) : (
          <FeedCard.CTA onClick={onOpen}>
            <ExternalLink size={17} className="mr-2" />
            {banner.ctaLabel || (banner.goal === 'WHATSAPP' ? tx('Falar no WhatsApp') : tx('Saiba mais'))}
          </FeedCard.CTA>
        )}
      </div>
    </FeedCard.Root>
  </ViewableAdSlot>
);
};

export default Community;


