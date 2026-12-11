import { QueryClient } from '@tanstack/react-query'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: false,
      retry: (failureCount, error) => {
        const code = (error as { code?: string }).code
        if (code && /^(42501|P0001|PGRST116|23)/.test(code)) return false
        return failureCount < 2
      },
    },
    mutations: { retry: false },
  },
})
