// RowController - Controller for Dataset Row endpoints
import { Request, Response } from 'express';
import { CreateRow } from '../../application/test-data/CreateRow.js';
import { UpdateRow } from '../../application/test-data/UpdateRow.js';
import { DeleteRow } from '../../application/test-data/DeleteRow.js';
import { GetRow } from '../../application/test-data/GetRow.js';
import { ListRows } from '../../application/test-data/ListRows.js';
import { createSuccessResponse } from "../../shared/ApiResponse.js";
import { parseRowPage } from '../../application/test-data/RowPage.js';
import { ValidationError } from '../../shared/errors.js';

export class RowController {
    constructor(private readonly createRow: CreateRow, private readonly updateRow: UpdateRow, private readonly deleteRow: DeleteRow, private readonly getRow: GetRow, private readonly listRows: ListRows, private readonly datasetRowRepository: import('../../infrastructure/test-data/DatasetRowRepository.js').DatasetRowRepository) { }
    async list(req: Request, res: Response): Promise<void> {
        const datasetId = req.query.datasetId as string | undefined;
        if (!datasetId) {
            throw new Error('datasetId is required');
        }
        const options = req.query.limit !== undefined ? parseRowPage(req.query) : undefined;
        const rows = options
            ? await this.datasetRowRepository.listPage(req.params.projectId, datasetId, options)
            : await this.listRows.execute(datasetId, req.params.projectId);
        res.status(200).json(createSuccessResponse(rows));
    }
    async checkUnique(req: Request, res: Response): Promise<void> {
        const { datasetId, rowId, field, value } = req.body ?? {};
        if (typeof datasetId !== 'string' || !datasetId || typeof rowId !== 'string' || !rowId ||
            typeof field !== 'string' || !field || field.length > 200 ||
            !['string', 'number', 'boolean'].includes(typeof value)) throw new ValidationError('Invalid uniqueness check.');
        const rows = await this.listRows.execute(datasetId, req.params.projectId);
        const duplicate = rows.some(row => row.id !== rowId && row.values[field] === value);
        res.status(200).json(createSuccessResponse({ duplicate }));
    }

    async create(req: Request, res: Response): Promise<void> {
        const projectId = req.params.projectId;
        const { datasetId, values } = req.body;
        const row = await this.createRow.execute({ projectId, datasetId, values });
        res.status(201).json(createSuccessResponse(row));
    }
    async get(req: Request, res: Response): Promise<void> {
        const { rowId } = req.params;
        const row = await this.getRow.execute(rowId);
        res.status(200).json(createSuccessResponse(row));
    }
    async update(req: Request, res: Response): Promise<void> {
        const { rowId } = req.params;
        const { values } = req.body;
        const row = await this.updateRow.execute({ id: rowId, values });
        res.status(200).json(createSuccessResponse(row));
    }
    async delete(req: Request, res: Response): Promise<void> {
        const { rowId } = req.params;
        await this.deleteRow.execute(rowId);
        res.status(204).send();
    }
    async reserve(req: Request, res: Response): Promise<void> {
        const projectId = req.params.projectId;
        const datasetId = String(req.body.datasetId || '');
        const consumerId = String(req.body.consumerId || '');
        if (!datasetId || !consumerId) throw new Error('datasetId and consumerId are required');
        const row = await this.datasetRowRepository.reserveFirstAvailable(projectId, datasetId, consumerId);
        if (!row) {
            res.status(409).json({ success: false, message: 'No unreserved test data rows remain in this dataset' });
            return;
        }
        res.status(200).json(createSuccessResponse(row));
    }
}
export default RowController;

