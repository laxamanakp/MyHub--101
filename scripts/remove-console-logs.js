/**
 * Codemod to remove console.log statements across JS/TS files.
 */
module.exports = function removeConsoleLogs(fileInfo, api) {
  const j = api.jscodeshift;
  const root = j(fileInfo.source);

  root
    .find(j.ExpressionStatement, {
      expression: {
        type: 'CallExpression',
        callee: {
          type: 'MemberExpression',
          object: { name: 'console' },
          property: { name: 'log' },
        },
      },
    })
    .remove();

  return root.toSource();
};



