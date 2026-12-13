import React from 'react';

// Trường form: nhãn + điều khiển (children) + gợi ý/lỗi. Truyền `id` trùng id của điều khiển.
export function RequiredMark() {
  return <span className="ui-req" aria-hidden="true">*</span>;
}

export function FormField({ id, label, hint, error, required, children }) {
  const controlRequired = React.Children.toArray(children).some((child) =>
    React.isValidElement(child) && child.props.required,
  );
  return (
    <div className={`field ${error ? 'has-error' : ''}`}>
      <label htmlFor={id}>{label}{(required || controlRequired) && <RequiredMark />}</label>
      {children}
      {hint && !error && <small id={`${id}-hint`}>{hint}</small>}
      {error && <small id={`${id}-err`} className="field-error" role="alert">{error}</small>}
    </div>
  );
}
