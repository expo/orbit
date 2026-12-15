import { GraphQLClient } from 'graphql-request';
import { Config } from 'common-types';

import { getSdk } from '../graphql/generated/graphql';
import { getSessionSecret } from '../storage';

const endpoint = `${Config.api.origin}/graphql`;
const sessionSecret = getSessionSecret();

const headers = sessionSecret
  ? {
      'expo-session': sessionSecret,
    }
  : undefined;

export const graphqlSdk = getSdk(new GraphQLClient(endpoint, { headers }));

/** An SDK whose requests `signal` aborts, for callers that put a time limit on them. */
export function createGraphqlSdk(signal?: AbortSignal) {
  return getSdk(new GraphQLClient(endpoint, { headers, signal }));
}
