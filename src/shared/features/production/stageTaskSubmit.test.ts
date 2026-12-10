import { describe, expect, it } from 'vitest';
import { isWaitingForPreviousStage, needsStartBeforeSubmit } from './stageTaskSubmit';

describe('stageTaskSubmit', () => {
  it('ô chưa bắt đầu mà backend báo chưa start được thì đang chờ công đoạn trước', () => {
    expect(isWaitingForPreviousStage({ status: 'Assigned', isStartable: false })).toBe(true);
    expect(isWaitingForPreviousStage({ status: 'ReworkRequired', isStartable: false })).toBe(true);
    expect(needsStartBeforeSubmit({ status: 'Assigned', isStartable: false })).toBe(false);
  });

  it('ô start được hoặc đang làm thì không bị chặn', () => {
    expect(isWaitingForPreviousStage({ status: 'Assigned', isStartable: true })).toBe(false);
    expect(isWaitingForPreviousStage({ status: 'InProgress', isStartable: false })).toBe(false);
    expect(needsStartBeforeSubmit({ status: 'Assigned', isStartable: true })).toBe(true);
  });
});
