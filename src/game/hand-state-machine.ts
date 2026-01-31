import { setup, createActor, type ActorRefFrom } from 'xstate';

export type HandStreet =
  | 'waiting'
  | 'preflop'
  | 'flop'
  | 'turn'
  | 'river'
  | 'showdown'
  | 'complete';

export type HandEvent =
  | { type: 'START_HAND' }
  | { type: 'ADVANCE_STREET' }
  | { type: 'ALL_IN_RUNOUT' }
  | { type: 'SINGLE_WINNER' }
  | { type: 'AWARD_POT' };

export interface HandContext {
  tableId: string;
  handId: string;
  street: HandStreet;
  transitionHistory: Array<{
    from: HandStreet;
    to: HandStreet;
    trigger: string;
    timestamp: Date;
  }>;
}

export const handStateMachine = setup({
  types: {
    context: {} as HandContext,
    events: {} as HandEvent,
  },
  guards: {
    canAdvanceStreet: ({ context }) => {
      const validTransitions: Record<HandStreet, HandStreet | null> = {
        waiting: null,
        preflop: 'flop',
        flop: 'turn',
        turn: 'river',
        river: 'showdown',
        showdown: null,
        complete: null,
      };
      return validTransitions[context.street] !== null;
    },
    canGoToShowdown: ({ context }) => {
      return ['preflop', 'flop', 'turn', 'river'].includes(context.street);
    },
    isInActiveStreet: ({ context }) => {
      return ['preflop', 'flop', 'turn', 'river'].includes(context.street);
    },
  },
  actions: {
    recordTransition: (
      { context },
      params: { from: HandStreet; to: HandStreet; trigger: string },
    ) => {
      context.transitionHistory.push({
        from: params.from,
        to: params.to,
        trigger: params.trigger,
        timestamp: new Date(),
      });
    },
    updateStreet: ({ context }, params: { street: HandStreet }) => {
      context.street = params.street;
    },
  },
}).createMachine({
  id: 'handStateMachine',
  initial: 'waiting',
  context: {
    tableId: '',
    handId: '',
    street: 'waiting',
    transitionHistory: [],
  },
  states: {
    waiting: {
      on: {
        START_HAND: {
          target: 'preflop',
          actions: [
            {
              type: 'recordTransition',
              params: { from: 'waiting', to: 'preflop', trigger: 'START_HAND' },
            },
            { type: 'updateStreet', params: { street: 'preflop' } },
          ],
        },
      },
    },
    preflop: {
      on: {
        ADVANCE_STREET: {
          target: 'flop',
          actions: [
            {
              type: 'recordTransition',
              params: {
                from: 'preflop',
                to: 'flop',
                trigger: 'ADVANCE_STREET',
              },
            },
            { type: 'updateStreet', params: { street: 'flop' } },
          ],
        },
        ALL_IN_RUNOUT: {
          target: 'showdown',
          actions: [
            {
              type: 'recordTransition',
              params: {
                from: 'preflop',
                to: 'showdown',
                trigger: 'ALL_IN_RUNOUT',
              },
            },
            { type: 'updateStreet', params: { street: 'showdown' } },
          ],
        },
        SINGLE_WINNER: {
          target: 'complete',
          actions: [
            {
              type: 'recordTransition',
              params: {
                from: 'preflop',
                to: 'complete',
                trigger: 'SINGLE_WINNER',
              },
            },
            { type: 'updateStreet', params: { street: 'complete' } },
          ],
        },
      },
    },
    flop: {
      on: {
        ADVANCE_STREET: {
          target: 'turn',
          actions: [
            {
              type: 'recordTransition',
              params: { from: 'flop', to: 'turn', trigger: 'ADVANCE_STREET' },
            },
            { type: 'updateStreet', params: { street: 'turn' } },
          ],
        },
        ALL_IN_RUNOUT: {
          target: 'showdown',
          actions: [
            {
              type: 'recordTransition',
              params: {
                from: 'flop',
                to: 'showdown',
                trigger: 'ALL_IN_RUNOUT',
              },
            },
            { type: 'updateStreet', params: { street: 'showdown' } },
          ],
        },
        SINGLE_WINNER: {
          target: 'complete',
          actions: [
            {
              type: 'recordTransition',
              params: {
                from: 'flop',
                to: 'complete',
                trigger: 'SINGLE_WINNER',
              },
            },
            { type: 'updateStreet', params: { street: 'complete' } },
          ],
        },
      },
    },
    turn: {
      on: {
        ADVANCE_STREET: {
          target: 'river',
          actions: [
            {
              type: 'recordTransition',
              params: { from: 'turn', to: 'river', trigger: 'ADVANCE_STREET' },
            },
            { type: 'updateStreet', params: { street: 'river' } },
          ],
        },
        ALL_IN_RUNOUT: {
          target: 'showdown',
          actions: [
            {
              type: 'recordTransition',
              params: {
                from: 'turn',
                to: 'showdown',
                trigger: 'ALL_IN_RUNOUT',
              },
            },
            { type: 'updateStreet', params: { street: 'showdown' } },
          ],
        },
        SINGLE_WINNER: {
          target: 'complete',
          actions: [
            {
              type: 'recordTransition',
              params: {
                from: 'turn',
                to: 'complete',
                trigger: 'SINGLE_WINNER',
              },
            },
            { type: 'updateStreet', params: { street: 'complete' } },
          ],
        },
      },
    },
    river: {
      on: {
        ADVANCE_STREET: {
          target: 'showdown',
          actions: [
            {
              type: 'recordTransition',
              params: {
                from: 'river',
                to: 'showdown',
                trigger: 'ADVANCE_STREET',
              },
            },
            { type: 'updateStreet', params: { street: 'showdown' } },
          ],
        },
        ALL_IN_RUNOUT: {
          target: 'showdown',
          actions: [
            {
              type: 'recordTransition',
              params: {
                from: 'river',
                to: 'showdown',
                trigger: 'ALL_IN_RUNOUT',
              },
            },
            { type: 'updateStreet', params: { street: 'showdown' } },
          ],
        },
        SINGLE_WINNER: {
          target: 'complete',
          actions: [
            {
              type: 'recordTransition',
              params: {
                from: 'river',
                to: 'complete',
                trigger: 'SINGLE_WINNER',
              },
            },
            { type: 'updateStreet', params: { street: 'complete' } },
          ],
        },
      },
    },
    showdown: {
      on: {
        AWARD_POT: {
          target: 'complete',
          actions: [
            {
              type: 'recordTransition',
              params: {
                from: 'showdown',
                to: 'complete',
                trigger: 'AWARD_POT',
              },
            },
            { type: 'updateStreet', params: { street: 'complete' } },
          ],
        },
      },
    },
    complete: {
      type: 'final',
    },
  },
});

type HandActor = ActorRefFrom<typeof handStateMachine>;

export class HandStateMachineService {
  private actors: Map<string, HandActor> = new Map();

  createActor(
    tableId: string,
    handId: string,
    initialStreet: HandStreet = 'waiting',
  ): HandActor {
    const actor = createActor(handStateMachine, {
      input: {
        tableId,
        handId,
        street: initialStreet,
        transitionHistory: [],
      },
    });
    actor.start();
    this.actors.set(handId, actor);
    return actor;
  }

  getActor(handId: string): HandActor | undefined {
    return this.actors.get(handId);
  }

  send(handId: string, event: HandEvent): boolean {
    const actor = this.actors.get(handId);
    if (!actor) {
      return false;
    }
    actor.send(event);
    return true;
  }

  getState(handId: string): HandStreet | null {
    const actor = this.actors.get(handId);
    if (!actor) {
      return null;
    }
    const snapshot = actor.getSnapshot();
    return snapshot.value as HandStreet;
  }

  canTransition(handId: string, event: HandEvent): boolean {
    const actor = this.actors.get(handId);
    if (!actor) {
      return false;
    }
    const snapshot = actor.getSnapshot();
    return snapshot.can(event);
  }

  removeActor(handId: string): void {
    const actor = this.actors.get(handId);
    if (actor) {
      actor.stop();
      this.actors.delete(handId);
    }
  }

  getTransitionHistory(handId: string): Array<{
    from: HandStreet;
    to: HandStreet;
    trigger: string;
    timestamp: Date;
  }> {
    const actor = this.actors.get(handId);
    if (!actor) {
      return [];
    }
    return actor.getSnapshot().context.transitionHistory;
  }
}

export function getNextStreet(currentStreet: HandStreet): HandStreet | null {
  const streetOrder: Record<HandStreet, HandStreet | null> = {
    waiting: 'preflop',
    preflop: 'flop',
    flop: 'turn',
    turn: 'river',
    river: 'showdown',
    showdown: 'complete',
    complete: null,
  };
  return streetOrder[currentStreet];
}

export function isValidTransition(from: HandStreet, to: HandStreet): boolean {
  const validTransitions: Record<HandStreet, HandStreet[]> = {
    waiting: ['preflop'],
    preflop: ['flop', 'showdown', 'complete'],
    flop: ['turn', 'showdown', 'complete'],
    turn: ['river', 'showdown', 'complete'],
    river: ['showdown', 'complete'],
    showdown: ['complete'],
    complete: [],
  };
  return validTransitions[from]?.includes(to) ?? false;
}
