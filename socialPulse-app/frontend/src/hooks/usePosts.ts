import { useCallback } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { RootState, AppDispatch } from '../store/store';
import { fetchPosts, createPost, deletePost } from '../store/postsSlice';

export const usePosts = () => {
  const dispatch = useDispatch<AppDispatch>();
  const { items, loading, error, total, page } = useSelector((s: RootState) => s.posts);

  const handleFetchPosts = useCallback(
    (params?: { page?: number; limit?: number }) => dispatch(fetchPosts(params || {})),
    [dispatch]
  );

  const handleCreatePost = useCallback(
    (data: Parameters<typeof createPost>[0]) => dispatch(createPost(data)),
    [dispatch]
  );

  const handleDeletePost = useCallback(
    (id: string) => dispatch(deletePost(id)),
    [dispatch]
  );

  return {
    posts: items,
    loading,
    error,
    total,
    page,
    fetchPosts: handleFetchPosts,
    createPost: handleCreatePost,
    deletePost: handleDeletePost,
  };
};
