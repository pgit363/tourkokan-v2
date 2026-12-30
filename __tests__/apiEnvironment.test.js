import {apiEnvironment} from '../src/Services/apiEnvironment';

describe('apiEnvironment', () => {
  it('shows no tag for production', () => {
    expect(apiEnvironment('https://api.tourkokan.com/api/')).toBeNull();
    expect(apiEnvironment('https://API.tourkokan.com/api/')).toBeNull();
  });

  it('tags the test backend', () => {
    expect(apiEnvironment('https://api-test.tourkokan.com/api/')).toBe('test');
  });

  it('tags a backend on this machine or network as local', () => {
    [
      'http://localhost:8000/api/',
      'http://127.0.0.1:8000/api/',
      'http://10.0.2.2:8002/api/',
      'http://192.168.1.11:8000/api/',
      'http://tourkokan.test/api/',
    ].forEach(url => expect(apiEnvironment(url)).toBe('local'));
  });

  it('tags any other address, and a missing one, rather than hide it', () => {
    expect(apiEnvironment('https://probytesolution.in/api/')).toBe('dev');
    expect(apiEnvironment('')).toBe('dev');
    expect(apiEnvironment(undefined)).toBe('dev');
  });

  it('is not fooled by production in the path or a lookalike host', () => {
    expect(apiEnvironment('https://evil.example/api.tourkokan.com/')).toBe('dev');
    expect(apiEnvironment('https://api.tourkokan.com.evil.example/')).toBe('dev');
  });
});
