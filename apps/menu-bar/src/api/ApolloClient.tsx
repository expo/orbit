import {
  ApolloClient,
  ApolloLink,
  HttpLink,
  InMemoryCache,
  concat,
  ApolloProvider,
} from '@apollo/client';
import { MMKVWrapper, persistCache } from 'apollo3-cache-persist';
import { Config } from 'common-types';
import { Platform } from 'react-native';

import possibleTypesData from '../generated/graphql.possibleTypes.json';
import { sessionSecretStorageKey, storage, webKeyPrefix } from '../modules/Storage';

const httpLink = new HttpLink({
  uri: `${Config.api.origin}/graphql`,
});

const { possibleTypes } = possibleTypesData;
const cache = new InMemoryCache({
  possibleTypes,
  typePolicies: {
    AppQuery: {
      keyFields: ['byId', ['id']],
    },
    AccountQuery: {
      keyFields: ['byId', ['id']],
    },
    App: {
      keyFields: ['id'],
    },
  },
});

const authMiddlewareLink = new ApolloLink((operation, forward) => {
  const sessionSecret = storage.getString('sessionSecret');
  if (sessionSecret) {
    operation.setContext(({ headers = {} }) => ({
      headers: {
        ...headers,
        'expo-session': sessionSecret,
      },
    }));
  }

  return forward(operation);
});

async function init() {
  await persistCache({
    cache,
    storage: new MMKVWrapper(storage),
    key: 'apollo-cache-persist',
  });
}
init();

export const apolloClient = new ApolloClient({
  link: concat(authMiddlewareLink, httpLink),
  cache,
});

// In Electron each window has its own Apollo store. When another window logs in or out, the
// data in the store of this window belongs to the old user.
if (Platform.OS === 'web' && typeof window !== 'undefined') {
  window.addEventListener('storage', ({ key }) => {
    if (key === `${webKeyPrefix}${sessionSecretStorageKey}`) {
      apolloClient.resetStore();
    }
  });
}

export function resetApolloStore() {
  apolloClient.resetStore();
  storage.delete('apollo-cache-persist');
}

export function withApolloProvider<P extends object>(Component: React.ComponentType<P>) {
  return (props: P) => {
    return (
      <ApolloProvider client={apolloClient}>
        <Component {...props} />
      </ApolloProvider>
    );
  };
}
