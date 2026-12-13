import React, { useState } from 'react';
import { DataTable, FilterBar, FormField, Modal, PageHeader, StatusBadge, Tag } from '../ui';
import { useApp } from '../../state/store';
import { hasPerm } from '../../lib/access';
import { putConfig } from '../../data/admin';
import EmailSettings from './EmailSettings';
import Select from '../Select';
import { cols, dt, isoOrUndef, LoadView, useLoad, useRun } from './kit';

const VST = { ACTIVE: ['Đang dùng', 'ok'], SCHEDULED: ['Đã lên lịch', 'info'], RETIRED: ['Đã thay thế', 'neutral'] };
const TEMPLATE_OPTIONS = [
  ['FLEXIBLE', 'Linh hoạt'],
  ['STANDARD', 'Tiêu chuẩn'],
  ['NON_REFUNDABLE', 'Không hoàn tiền'],
];
const CANCELLATION_GROUPS = { FLEXIBLE: 'Linh hoạt', STANDARD: 'Tiêu chuẩn', NON_REFUNDABLE: 'Không hoàn tiền' };

const numberField = (path, label, unit, min, max, note, extra = {}) => ({
  path, label, unit, min, max, note, type: 'number', ...extra,
});
const percentField = (path, label, min, max, note, extra = {}) => ({
  path, label, unit: '%', min, max, note, type: 'number', scale: 100, step: 0.01, ...extra,
});

const CONFIG_META = {
  'pricing.serviceFee': {
    title: 'Phí dịch vụ',
    description: 'Thiết lập phí dịch vụ tính trên tiền phòng của đơn đặt.',
    fields: [
      percentField('bps', 'Tỷ lệ phí dịch vụ', 0, 20, 'Phần trăm tính trên tiền phòng; có thể nhập đến hai chữ số thập phân.'),
      numberField('minVnd', 'Mức phí tối thiểu', 'đồng', 0, 1_000_000, 'Mức phí tối thiểu thu cho mỗi đơn.'),
      numberField('roundToVnd', 'Bước làm tròn', 'đồng', 1, 100_000, 'Phí sau khi tính được làm tròn theo bội số này.'),
    ],
  },
  'pricing.shuttle': {
    title: 'Giá xe đưa đón',
    description: 'Thiết lập giá cơ bản, giá theo quãng đường và phụ phí ban đêm.',
    fields: [
      numberField('baseVnd', 'Phí mở cửa', 'đồng', 0, 10_000_000, 'Giá cơ bản cho một lượt xe.'),
      numberField('baseKm', 'Quãng đường đã gồm', 'km', 0, 100, 'Số km đã bao gồm trong phí mở cửa.'),
      numberField('perKmVnd', 'Giá mỗi km vượt', 'đồng/km', 0, 1_000_000, 'Áp dụng cho từng km vượt quãng đường đã gồm.'),
      percentField('nightSurchargeBps', 'Phụ phí ban đêm', 0, 100, 'Phần trăm phụ phí áp dụng trong khung giờ ban đêm.'),
      numberField('maxKm', 'Quãng đường tối đa', 'km', 1, 200, 'Giới hạn quãng đường được phép đặt xe.'),
    ],
  },
  'flight.thresholds': {
    title: 'Ngưỡng chuyến bay',
    description: 'Các mốc thời gian dùng để xác định chuyến bay trễ và chuyến bay sắp khởi hành.',
    fields: [
      numberField('delayHours', 'Ngưỡng xác định chuyến bay trễ', 'giờ', 1, 48, 'Chuyến bay được xem là trễ khi thời gian trễ vượt ngưỡng này.'),
      numberField('nearDepartureHours', 'Ngưỡng sắp khởi hành', 'giờ', 1, 48, 'Khoảng thời gian để nhận diện chuyến bay sắp khởi hành.'),
    ],
  },
  'booking.hold': {
    title: 'Giữ chỗ và xác nhận đặt phòng',
    description: 'Thời hạn thanh toán trực tuyến, nhắc xác nhận và xử lý đơn chờ khách sạn.',
    fields: [
      numberField('holdMinutes', 'Thời gian giữ chỗ chờ thanh toán', 'phút', 1, 120, 'Hết thời gian này, chỗ giữ cho đơn chưa thanh toán sẽ được giải phóng.'),
      numberField('approvalRemindMin', 'Thời gian nhắc khách sạn xác nhận', 'phút', 1, 120, 'Mốc gửi nhắc khi đơn đang chờ khách sạn xác nhận.'),
      numberField('approvalAlertMin', 'Thời gian báo quản trị viên', 'phút', 1, 120, 'Mốc cảnh báo quản trị viên nếu đơn vẫn chưa được xác nhận.'),
      numberField('approvalExpireMin', 'Thời gian hết hạn duyệt thủ công', 'phút', 1, 240, 'Hết thời gian này, yêu cầu duyệt thủ công sẽ hết hạn.'),
      numberField('noShowGraceMin', 'Thời gian ân hạn khách không đến', 'phút', 0, 600, 'Khoảng chờ thêm trước khi ghi nhận khách không đến.'),
    ],
  },
  'delay.hotelConfirmMin': {
    title: 'Thời hạn khách sạn xác nhận',
    description: 'Thời gian khách sạn có để xác nhận một yêu cầu lưu trú do chuyến bay bị trễ.',
    fields: [numberField('minutes', 'Thời hạn xác nhận', 'phút', 1, 60, 'Hết thời gian này hệ thống có thể chuyển sang bước xử lý tiếp theo.')],
  },
  'delay.maxTransfers': {
    title: 'Số lần chuyển khách sạn tối đa',
    description: 'Giới hạn số lần hệ thống chuyển yêu cầu sang khách sạn khác.',
    fields: [numberField('count', 'Số lần chuyển tối đa', 'lần', 0, 20, 'Khi vượt giới hạn, nhóm yêu cầu được đánh dấu thất bại để nhân viên xử lý.')],
  },
  'delay.maxWaitMin': {
    title: 'Thời gian chờ tối đa',
    description: 'Giới hạn tổng thời gian chờ xử lý một nhóm yêu cầu do chuyến bay bị trễ.',
    fields: [numberField('minutes', 'Thời gian chờ tối đa', 'phút', 1, 240, 'Tính từ lần gửi yêu cầu đầu tiên của nhóm.')],
  },
  'delay.sweepSec': {
    title: 'Chu kỳ kiểm tra yêu cầu quá hạn',
    description: 'Tần suất hệ thống quét các đề nghị đã quá hạn; thay đổi cần khởi động lại API.',
    fields: [numberField('seconds', 'Chu kỳ kiểm tra', 'giây', 1, 300, 'Khoảng thời gian giữa hai lần quét.')],
  },
  'cancellation.fee': {
    title: 'Phí hủy đặt phòng',
    description: 'Thiết lập ngưỡng miễn phí, tỷ lệ giữ lại và cách tính phí cho từng gói hủy.',
    fields: [
      ...Object.entries(CANCELLATION_GROUPS).flatMap(([group, groupLabel]) => [
        numberField(`${group}.freeHours`, 'Ngưỡng miễn phí', 'giờ', 0, 720, 'Còn ít nhất số giờ này trước giờ nhận phòng thì được miễn phí. Đánh dấu “Không áp dụng” nếu không có ngưỡng.', { groupLabel, nullable: true }),
        numberField(`${group}.partialHours`, 'Ngưỡng áp dụng phí một phần', 'giờ', 0, 720, 'Còn ít nhất số giờ này thì áp dụng tỷ lệ giữ lại một phần.', { groupLabel, nullable: true }),
        percentField(`${group}.partialBps`, 'Tỷ lệ giữ lại một phần', 0, 100, 'Tỷ lệ tính trên cơ sở phí được chọn.', { groupLabel }),
        percentField(`${group}.lateBps`, 'Tỷ lệ giữ lại khi hủy muộn', 0, 100, 'Tỷ lệ áp dụng khi không còn thuộc ngưỡng miễn phí hoặc phí một phần.', { groupLabel }),
        { path: `${group}.base`, label: 'Cơ sở tính phí', note: 'Chọn tính phí theo đêm đầu tiên hoặc tất cả các đêm.', type: 'select', options: [['FIRST_NIGHT', 'Đêm đầu tiên'], ['ALL_NIGHTS', 'Tất cả các đêm']], groupLabel },
      ]),
    ],
  },
  'cancellation.limits': {
    title: 'Giới hạn chính sách hủy',
    description: 'Thiết lập gói hủy mặc định và các mốc thời gian xử lý ngoại lệ.',
    fields: [
      { path: 'defaultTemplate', label: 'Gói hủy mặc định', note: 'Gói được chọn mặc định khi tạo chính sách cho khách sạn.', type: 'select', options: TEMPLATE_OPTIONS },
      numberField('cleaningBufferMaxMin', 'Khoảng đệm dọn phòng tối đa', 'phút', 0, 240, 'Giới hạn trên cho khoảng đệm dọn phòng của khách sạn.'),
      numberField('exceptionReviewNearMin', 'Thời hạn xem xét ngoại lệ gần ngày nhận', 'phút', 1, 1440, 'Thời hạn xử lý ngoại lệ khi ngày nhận phòng đã gần.'),
      numberField('exceptionReviewFarMin', 'Thời hạn xem xét ngoại lệ xa ngày nhận', 'phút', 1, 2880, 'Thời hạn xử lý ngoại lệ khi ngày nhận phòng còn xa.'),
    ],
  },
  payout: {
    title: 'Chi trả',
    description: 'Các ngưỡng áp dụng cho quy trình chi trả và phê duyệt bổ sung.',
    fields: [
      numberField('windowHours', 'Khoảng thời gian áp dụng', 'giờ', 0, 168, 'Khoảng thời gian cấu hình được áp dụng trong quy trình chi trả.'),
      numberField('secondApprovalVnd', 'Ngưỡng cần phê duyệt lần hai', 'đồng', 0, 10_000_000_000, 'Khoản chi trả từ ngưỡng này cần thêm một lần phê duyệt.'),
    ],
  },
  settlement: {
    title: 'Đối soát',
    description: 'Thiết lập hạn thanh toán và thời gian lưu hiển thị bảng kê.',
    fields: [
      numberField('dueDays', 'Hạn thanh toán', 'ngày', 1, 60, 'Số ngày thanh toán kể từ mốc đối soát.'),
      numberField('hideAfterDays', 'Ẩn bảng kê sau', 'ngày', 1, 120, 'Số ngày trước khi bảng kê cũ được ẩn khỏi danh sách mặc định.'),
    ],
  },
  retention: {
    title: 'Thời hạn lưu dữ liệu',
    description: 'Thời gian lưu nhật ký kiểm toán và dữ liệu vị trí.',
    fields: [
      numberField('auditMonths', 'Nhật ký kiểm toán', 'tháng', 12, 120, 'Thời gian lưu nhật ký kiểm toán.'),
      numberField('vehicleLocationDays', 'Vị trí xe', 'ngày', 1, 365, 'Thời gian lưu dữ liệu vị trí xe.'),
      numberField('sosLocationDays', 'Vị trí khi SOS', 'ngày', 1, 365, 'Thời gian lưu dữ liệu vị trí phát sinh từ SOS.'),
    ],
  },
  'shuttle.ops': {
    title: 'Vận hành xe đưa đón',
    description: 'Thời gian chờ khách tại điểm đón trước khi ghi nhận khách vắng mặt.',
    fields: [numberField('guestAbsentMin', 'Thời gian chờ khách', 'phút', 1, 120, 'Thời gian chờ trước khi tài xế có thể báo khách vắng mặt.')],
  },
  dispute: {
    title: 'Khiếu nại bảng kê',
    description: 'Thời hạn gửi khiếu nại và thời gian khách sạn phản hồi.',
    fields: [
      numberField('windowDays', 'Thời hạn gửi khiếu nại', 'ngày', 1, 60, 'Khoảng thời gian đơn vị chi trả được phép gửi khiếu nại.'),
      numberField('hotelReplyHours', 'Thời hạn khách sạn phản hồi', 'giờ', 1, 240, 'Thời gian khách sạn có để phản hồi khiếu nại.'),
    ],
  },
  refund: {
    title: 'Hoàn tiền',
    description: 'Số lần thử lại cổng thanh toán và thời hạn sử dụng liên kết nhận tiền.',
    fields: [
      numberField('gatewayRetries', 'Số lần thử lại cổng thanh toán', 'lần', 0, 10, 'Số lần tối đa hệ thống thử lại khi yêu cầu hoàn tiền thất bại.'),
      numberField('claimLinkDays', 'Thời hạn liên kết nhận tiền', 'ngày', 1, 30, 'Số ngày liên kết nhận tiền còn hiệu lực.'),
    ],
  },
  'delay.arriveBeforeMin': {
    title: 'Thời gian có mặt tại sân bay',
    description: 'Khoảng thời gian khách cần có mặt tại sân bay trước giờ bay.',
    fields: [numberField('minutes', 'Có mặt trước giờ bay', 'phút', 0, 600, 'Khoảng thời gian được tính ngược từ giờ khởi hành.')],
  },
  'delay.bufferMin': {
    title: 'Khoảng dự phòng di chuyển',
    description: 'Thời gian dự phòng cộng thêm khi tính giờ rời khách sạn để ra sân bay.',
    fields: [numberField('minutes', 'Thời gian dự phòng', 'phút', 0, 240, 'Giá trị được cộng vào thời gian di chuyển ước tính.')],
  },
  'delay.minLeadMin': {
    title: 'Ngưỡng cảnh báo đổi giờ bay sớm',
    description: 'Ngưỡng còn lại trước giờ rời khách sạn để cảnh báo khi chuyến bay được đổi sớm hơn.',
    fields: [numberField('minutes', 'Thời gian ngưỡng', 'phút', 0, 240, 'Nếu thời gian còn lại thấp hơn ngưỡng này, hệ thống không tự rút ngắn giờ rời khách sạn.')],
  },
};

function configCategory(configKey) {
  if (configKey.startsWith('pricing.')) return 'Giá và phí';
  if (configKey.startsWith('flight.')) return 'Chuyến bay';
  if (configKey.startsWith('booking.')) return 'Đặt phòng';
  if (configKey.startsWith('cancellation.')) return 'Hủy đặt phòng';
  if (configKey.startsWith('delay.')) return 'Điều phối trễ chuyến';
  if (configKey === 'payout' || configKey === 'settlement') return 'Tài chính';
  if (configKey === 'retention') return 'Lưu trữ';
  if (configKey.startsWith('shuttle.')) return 'Xe đưa đón';
  if (configKey === 'dispute') return 'Khiếu nại';
  if (configKey === 'refund') return 'Hoàn tiền';
  return 'Khác';
}

const getPath = (value, path) => path.split('.').reduce((result, part) => result?.[part], value);
function setPath(value, path, next) {
  const [head, ...tail] = path.split('.');
  return {
    ...value,
    [head]: tail.length ? setPath(value?.[head] || {}, tail.join('.'), next) : next,
  };
}

function formatField(field, value) {
  if (value == null) return 'Không áp dụng';
  if (field.type === 'select') return field.options.find(([key]) => key === value)?.[1] ?? '—';
  const shown = field.scale ? value / field.scale : value;
  const formatted = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: field.scale ? 2 : 0 }).format(shown);
  return field.unit === 'đồng' || field.unit === 'đồng/km'
    ? `${formatted} ${field.unit === 'đồng/km' ? 'đồng/km' : 'đồng'}`
    : `${formatted}${field.unit ? ` ${field.unit}` : ''}`;
}

function ValueSummary({ configKey, value }) {
  const meta = CONFIG_META[configKey];
  if (!meta) return <span className="muted">Chưa có mô tả giá trị cho tham số này.</span>;
  let lastGroup = null;
  return (
    <div className="tw:grid tw:gap-1">
      {meta.fields.map((field) => {
        const groupChanged = field.groupLabel && field.groupLabel !== lastGroup;
        if (field.groupLabel) lastGroup = field.groupLabel;
        return (
          <React.Fragment key={field.path}>
            {groupChanged && <strong className="tw:mt-1">{field.groupLabel}</strong>}
            <div className="tw:flex tw:flex-wrap tw:gap-x-1">
              <span>{field.label}:</span><strong>{formatField(field, getPath(value, field.path))}</strong>
            </div>
          </React.Fragment>
        );
      })}
    </div>
  );
}

function ConfigField({ field, value, onChange, index }) {
  const id = `cfg-field-${index}`;
  const current = getPath(value, field.path);
  const set = (next) => onChange(setPath(value, field.path, next));
  const help = field.unit ? `${field.note} Đơn vị: ${field.unit}.` : field.note;

  if (field.type === 'select') {
    return (
      <FormField id={id} label={field.label} hint={help} required>
        <Select id={id} value={current} onChange={(e) => set(e.target.value)}>
          {field.options.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </Select>
      </FormField>
    );
  }

  const inputValue = current == null ? '' : field.scale ? current / field.scale : current;
  const nullable = field.nullable;
  return (
    <FormField id={id} label={field.label} hint={help} required>
      {nullable && (
        <label className="tw:mb-2 tw:flex tw:items-center tw:gap-2 tw:text-xs tw:font-normal">
          <input type="checkbox" checked={current == null} onChange={(e) => set(e.target.checked ? null : 0)} />
          Không áp dụng ngưỡng này
        </label>
      )}
      <input
        id={id}
        type="number"
        min={field.min}
        max={field.max}
        step={field.step || 1}
        value={inputValue}
        required={!nullable || current != null}
        disabled={nullable && current == null}
        onChange={(e) => set(e.target.value === '' ? '' : field.scale ? Math.round(Number(e.target.value) * field.scale) : Number(e.target.value))}
      />
    </FormField>
  );
}

function Versions({ configKey }) {
  const r = useLoad(`/configs/${encodeURIComponent(configKey)}/versions`, { limit: 50 });
  return (
    <LoadView r={r}>{({ items }) => (
      <DataTable
        rowKey={(version) => version.version}
        rows={items}
        empty="Chưa có phiên bản nào (đang dùng mặc định)."
        columns={cols([
          ['Phiên bản', (version) => `v${version.version}`],
          ['Trạng thái', (version) => <StatusBadge status={version.status} map={VST} />],
          ['Hiệu lực từ', (version) => dt(version.effectiveFrom)],
          ['Người sửa', (version) => version.changedBy?.name || version.changedBy?.id?.slice(0, 8) || '—'],
          ['Lý do', (version) => version.reason],
          ['Giá trị', (version) => <ValueSummary configKey={configKey} value={version.value} />],
        ])}
      />
    )}</LoadView>
  );
}

function Edit({ config, onDone }) {
  const [value, setValue] = useState(config.value);
  const [reason, setReason] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState('');
  const { run, busy, node } = useRun();
  const meta = CONFIG_META[config.key];

  const save = async (e) => {
    e.preventDefault();
    const result = await run(() => putConfig(config.key, {
      value,
      reason,
      ...(effectiveFrom && { effectiveFrom: isoOrUndef(effectiveFrom) }),
    }), 'Đã lưu phiên bản mới.');
    if (result.ok) onDone();
  };

  const groups = meta.fields.reduce((all, field) => {
    const name = field.groupLabel || '';
    const group = all.find((item) => item.name === name);
    if (group) group.fields.push(field);
    else all.push({ name, fields: [field] });
    return all;
  }, []);

  return (
    <Modal open onClose={onDone} title={`Chỉnh sửa: ${meta.title}`} size="lg">
      <form onSubmit={save} data-testid="config-edit">
        {node}
        <p className="muted">{meta.description}</p>
        {groups.map((group) => (
          <section className="tw:mb-5" key={group.name || 'general'}>
            {group.name && <h3 className="tw:mb-3 tw:text-base tw:font-bold">{group.name}</h3>}
            <div className="grid-2">
              {group.fields.map((field, index) => (
                <ConfigField
                  key={field.path}
                  field={field}
                  index={`${group.name || 'general'}-${index}`}
                  value={value}
                  onChange={setValue}
                />
              ))}
            </div>
          </section>
        ))}
        <div className="grid-2">
          <FormField id="cfg-reason" label="Lý do thay đổi">
            <input id="cfg-reason" value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} maxLength={500} />
          </FormField>
          <FormField id="cfg-effective" label="Thời điểm hiệu lực" hint="Để trống để áp dụng ngay; không chọn thời điểm trong quá khứ.">
            <input id="cfg-effective" type="datetime-local" value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} />
          </FormField>
        </div>
        <div className="row-actions">
          <button className="btn btn-primary" disabled={busy} data-testid="config-save">Lưu phiên bản mới</button>
          <button type="button" className="btn" onClick={onDone}>Hủy</button>
        </div>
      </form>
    </Modal>
  );
}

function ConfigName({ configKey }) {
  const meta = CONFIG_META[configKey];
  return <div><strong>{meta?.title || configKey}</strong><small className="muted tw:block">{configKey}</small></div>;
}

function ConfigsTable({ items, canEdit, onEdit, onVersions, openVersion, empty }) {
  return (
    <DataTable
      rowKey={(config) => config.key}
      rows={items}
      empty={empty}
      columns={cols([
        ['Tham số', (config) => <ConfigName configKey={config.key} />],
        ['Mô tả', (config) => CONFIG_META[config.key]?.description || 'Chưa có mô tả cho tham số này.'],
        ['Giá trị hiện tại', (config) => <ValueSummary configKey={config.key} value={config.value} />],
        ['Phiên bản', (config) => (
          <div className="tw:grid tw:gap-1">
            <Tag tone={config.isDefault ? 'neutral' : 'ok'}>{config.isDefault ? 'Mặc định' : `v${config.version}`}</Tag>
            {config.scheduled?.map((scheduled) => (
              <small className="muted" key={scheduled.version}>Đã lên lịch v{scheduled.version} · {dt(scheduled.effectiveFrom)}</small>
            ))}
          </div>
        )],
        ['Thao tác', (config) => (
          <span className="inline-form">
            <button type="button" className="btn btn-sm" onClick={() => onVersions(openVersion === config.key ? null : config.key)} data-testid="cfg-versions">Lịch sử</button>
            {canEdit(config)
              ? <button type="button" className="btn btn-sm btn-primary" onClick={() => onEdit(config)} data-testid="cfg-edit">Sửa</button>
              : <small className="muted" title={`Cần quyền ${config.writePerm}`}>Không đủ quyền sửa</small>}
          </span>
        )],
      ])}
    />
  );
}

export default function Configs() {
  const { state } = useApp();
  const r = useLoad('/configs');
  const [edit, setEdit] = useState(null);
  const [versionKey, setVersionKey] = useState(null);
  const [filters, setFilters] = useState({ query: '', category: '', version: 'all' });
  const [appliedFilters, setAppliedFilters] = useState(filters);
  const canEdit = (config) => !!CONFIG_META[config.key] && hasPerm(state.session, config.writePerm);
  const items = r.data?.items || [];
  const categories = [...new Set(items.map((config) => configCategory(config.key)))].sort((a, b) => a.localeCompare(b, 'vi'));
  const query = appliedFilters.query.trim().toLocaleLowerCase('vi');
  const filteredItems = items.filter((config) => {
    const meta = CONFIG_META[config.key];
    const searchable = [
      config.key,
      configCategory(config.key),
      meta?.title,
      meta?.description,
      ...(meta?.fields || []).flatMap((field) => [field.label, field.note, field.unit, field.groupLabel]),
    ].filter(Boolean).join(' ').toLocaleLowerCase('vi');
    const matchesQuery = !query || searchable.includes(query);
    const matchesCategory = !appliedFilters.category || configCategory(config.key) === appliedFilters.category;
    const matchesVersion = appliedFilters.version === 'all'
      || (appliedFilters.version === 'default' && config.isDefault)
      || (appliedFilters.version === 'custom' && !config.isDefault)
      || (appliedFilters.version === 'scheduled' && config.scheduled?.length > 0);
    return matchesQuery && matchesCategory && matchesVersion;
  });

  return (
    <>
      <PageHeader title="Cấu hình" description="Tham số hệ thống, giá trị hiện hành và lịch sử phiên bản" />
      {hasPerm(state.session, 'admin:config:write') && <EmailSettings />}
      {edit && CONFIG_META[edit.key] && (
        <Edit
          config={edit}
          onDone={() => {
            setEdit(null);
            r.reload();
          }}
        />
      )}
      {r.data && (
        <>
          <FilterBar
            testid="cfg-filters"
            onApply={() => setAppliedFilters(filters)}
            onReset={() => {
              const cleared = { query: '', category: '', version: 'all' };
              setFilters(cleared);
              setAppliedFilters(cleared);
            }}
          >
            <label className="ui-filterfield">
              <span className="ui-filterlabel">Từ khóa</span>
              <input
                className="filter-input"
                aria-label="Từ khóa cấu hình"
                placeholder="Tên, mã hoặc mô tả"
                value={filters.query}
                onChange={(e) => setFilters({ ...filters, query: e.target.value })}
              />
            </label>
            <label className="ui-filterfield">
              <span className="ui-filterlabel">Nhóm cấu hình</span>
              <Select
                aria-label="Nhóm cấu hình"
                value={filters.category}
                onChange={(e) => setFilters({ ...filters, category: e.target.value })}
              >
                <option value="">Tất cả nhóm</option>
                {categories.map((category) => <option key={category} value={category}>{category}</option>)}
              </Select>
            </label>
            <label className="ui-filterfield">
              <span className="ui-filterlabel">Trạng thái phiên bản</span>
              <Select
                aria-label="Trạng thái phiên bản"
                value={filters.version}
                onChange={(e) => setFilters({ ...filters, version: e.target.value })}
              >
                <option value="all">Tất cả</option>
                <option value="default">Mặc định</option>
                <option value="custom">Đã chỉnh sửa</option>
                <option value="scheduled">Có lịch áp dụng</option>
              </Select>
            </label>
          </FilterBar>
          <p className="muted">Hiển thị {filteredItems.length}/{items.length} cấu hình</p>
          <ConfigsTable
            items={filteredItems}
            canEdit={canEdit}
            onEdit={setEdit}
            onVersions={setVersionKey}
            openVersion={versionKey}
            empty="Không có cấu hình khớp bộ lọc."
          />
        </>
      )}
      {!r.data && r.loading && <DataTable rows={[]} columns={[]} loading />}
      {r.err && !r.data && <DataTable rows={[]} columns={[]} error={r.err} onRetry={r.reload} />}
      {versionKey && (
        <section className="card tw:mt-4" data-testid="config-versions">
          <div className="card-head">
            <h3>Lịch sử: <ConfigName configKey={versionKey} /></h3>
            <button type="button" className="btn btn-sm" onClick={() => setVersionKey(null)}>Đóng</button>
          </div>
          <Versions configKey={versionKey} />
        </section>
      )}
    </>
  );
}
