function Login() {
  return (
    <main>
      <h1>Log in</h1>
      <form onSubmit={(event) => event.preventDefault()}>
        <label>
          Email
          <input type="email" name="email" autoComplete="email" required />
        </label>
        <label>
          Password
          <input type="password" name="password" autoComplete="current-password" required />
        </label>
        <button type="submit">Log in</button>
      </form>
    </main>
  )
}

export default Login