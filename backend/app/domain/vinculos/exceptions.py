class ConflitoCadastroError(ValueError):
    """Erro disparado quando ha conflito de unicidade ou perfil no cadastro."""


class EntidadeVinculoNaoEncontradaError(LookupError):
    """Erro disparado quando instituicao, empresa ou turma nao existe no tenant."""
