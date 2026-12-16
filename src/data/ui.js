// Small bits of screen state shared across pages (the open post).
import { create } from 'zustand';

export const useUi = create(() => ({ postId: null }));
export const openPost = (id) => useUi.setState({ postId: id });
export const closePost = () => useUi.setState({ postId: null });
