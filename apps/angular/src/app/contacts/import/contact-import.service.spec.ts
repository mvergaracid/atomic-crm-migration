import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../core/auth.service';
import { CompanyResolverService } from '../../deals/import/company-resolver.service';
import { ContactsApiService } from '../contacts-api.service';
import { ContactImportService, ImportRow } from './contact-import.service';
import { TagResolverService } from './tag-resolver.service';

const TODAY = '2026-12-02T12:00:00.000Z';
const SALES_ID = 7;

describe('ContactImportService', () => {
  let create: ReturnType<typeof vi.fn>;
  let service: ContactImportService;

  beforeEach(() => {
    create = vi.fn((payload: unknown) => Promise.resolve({ id: 1, ...(payload as object) }));
    TestBed.configureTestingModule({
      providers: [
        { provide: ContactsApiService, useValue: { create } },
        {
          provide: AuthService,
          useValue: {
            identity: signal({ id: SALES_ID, first_name: 'Ada', last_name: 'Lovelace', administrator: false }),
          },
        },
        { provide: CompanyResolverService, useValue: { resolve: vi.fn(() => Promise.resolve(new Map())) } },
        { provide: TagResolverService, useValue: { resolve: vi.fn(() => Promise.resolve(new Map())) } },
      ],
    });
    service = TestBed.inject(ContactImportService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects the whole batch when a company cell is a number and creates none of its rows', async () => {
    // Arrange
    const batch: ImportRow[] = [{ first_name: 'Digits', company: 12345 }, { first_name: 'Neighbour' }];

    // Act
    const outcome = service.importBatch(batch, TODAY);

    // Assert
    await expect(outcome).rejects.toThrow(TypeError);
    expect(create).not.toHaveBeenCalled();
  });

  it('fails the batch at an unparsable date after the rows before it were sent', async () => {
    // Arrange
    const batch: ImportRow[] = [
      { first_name: 'R01' },
      { first_name: 'R02' },
      { first_name: 'R03', first_seen: 'not a date' },
      { first_name: 'R04' },
    ];

    // Act
    const outcome = service.importBatch(batch, TODAY);

    // Assert
    await expect(outcome).rejects.toThrow(RangeError);
    expect(create).toHaveBeenCalledTimes(2);
  });

  it('sends empty lists, not null, when no email or phone cell is filled', async () => {
    // Arrange
    const batch: ImportRow[] = [{ first_name: 'Bare' }];

    // Act
    await service.importBatch(batch, TODAY);

    // Assert
    expect(payloadOf(create, 0)).toMatchObject({ email_jsonb: [], phone_jsonb: [] });
  });

  it('uses the one instant of the import for blank first and last seen, and converts filled dates', async () => {
    // Arrange
    const batch: ImportRow[] = [
      { first_name: 'Blank' },
      { first_name: 'Dated', last_seen: '2024-04-06' },
    ];

    // Act
    await service.importBatch(batch, TODAY);

    // Assert
    expect(payloadOf(create, 0)).toMatchObject({ first_seen: TODAY, last_seen: TODAY });
    expect(payloadOf(create, 1)).toMatchObject({
      first_seen: TODAY,
      last_seen: new Date('2024-04-06').toISOString(),
    });
  });

  it('returns only the number of rows the database accepted, and logs the refused ones', async () => {
    // Arrange
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    create
      .mockImplementationOnce((payload: unknown) => Promise.resolve({ id: 1, ...(payload as object) }))
      .mockImplementationOnce(() => Promise.reject(new Error('refused')))
      .mockImplementationOnce((payload: unknown) => Promise.resolve({ id: 3, ...(payload as object) }));
    const batch: ImportRow[] = [{ first_name: 'A' }, { first_name: 'B' }, { first_name: 'C' }];

    // Act
    const accepted = await service.importBatch(batch, TODAY);

    // Assert
    expect(accepted).toBe(2);
    expect(errorSpy).toHaveBeenCalledWith('Failed to import a row', expect.any(Error));
  });
});

/** The payload sent to the API for the given call, as a plain record. */
function payloadOf(create: ReturnType<typeof vi.fn>, call: number): Record<string, unknown> {
  return create.mock.calls[call][0] as Record<string, unknown>;
}
